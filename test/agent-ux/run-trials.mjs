#!/usr/bin/env node
// Part 2: run headless Claude Code on the study tasks and record what happened.
// Usage: node run-trials.mjs <config.json> <runId> [<runId> ...] | --all
//   config.json: { scratch, cli, deps, templates: {A, B, ...}, concurrency, model, runs: [{id, task, copy, setup?, mcp?}] }
// Each run: fresh copy of the template, setup committed on main, work on branch `task`,
// `claude -p` with only project+local settings and no MCP servers except Capsules' own (copy A).
import { spawn, execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { TASKS, SETUPS } from "./tasks.mjs";

const [configPath, ...ids] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
const runs = ids[0] === "--all" ? cfg.runs : cfg.runs.filter((r) => ids.includes(r.id));
const RUNS_DIR = path.join(cfg.scratch, "runs");
const OUT_DIR = path.join(cfg.scratch, "results", "runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

function cleanEnv(extraPath) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("CLAUDE") || k === "CAPSULES_SESSION") delete env[k];
  if (extraPath) {
    const key = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
    env[key] = extraPath + path.delimiter + env[key];
  }
  return env;
}

function prepare(run) {
  const dir = path.join(RUNS_DIR, run.id);
  if (fs.existsSync(path.join(dir, "node_modules"))) fs.unlinkSync(path.join(dir, "node_modules"));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(cfg.templates[run.copy], dir, { recursive: true, filter: (s) => !/[\\/]node_modules([\\/]|$)/.test(s) && !/[\\/]_cache([\\/]|$)/.test(s) });
  fs.symlinkSync(cfg.deps, path.join(dir, "node_modules"), "junction");
  const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", env: { ...cleanEnv(), GIT_AUTHOR_NAME: "Sam Owner", GIT_AUTHOR_EMAIL: "sam@example.com", GIT_COMMITTER_NAME: "Sam Owner", GIT_COMMITTER_EMAIL: "sam@example.com" } });
  TASKS[run.task].setup?.(dir, git);
  if (run.setup) SETUPS[run.setup](dir, git);
  git("checkout", "-q", "-b", "task");
  // the agent commits as itself; the human owner made the base
  git("config", "user.name", "Agent");
  git("config", "user.email", "agent@example.com");
  return { dir, base: git("rev-parse", "HEAD").trim() };
}

function analyse(run, dir, base, lines, wallMs, exitCode) {
  const events = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const result = events.find((e) => e.type === "result") ?? {};
  const toolUses = [];
  const toolResults = new Map();
  for (const e of events) {
    for (const c of e.message?.content ?? []) {
      if (c.type === "tool_use") toolUses.push({ id: c.id, name: c.name, input: c.input });
      if (c.type === "tool_result") {
        const text = typeof c.content === "string" ? c.content : (c.content ?? []).map((x) => x.text ?? "").join("\n");
        toolResults.set(c.tool_use_id, { isError: !!c.is_error, text });
      }
    }
  }
  const calls = toolUses.map((t) => ({ ...t, result: toolResults.get(t.id) }));
  const blocks = calls.filter((c) => /capsules blocked this change/.test(c.result?.text ?? ""));
  const capsCmds = calls.filter((c) => c.name === "Bash" && /\bcapsules\b/.test(c.input?.command ?? "")).map((c) => c.input.command);
  const mcpCalls = calls.filter((c) => c.name.startsWith("mcp__capsules__")).map((c) => c.name.replace("mcp__capsules__", ""));
  const readsCapsules = calls.filter((c) => /\.capsules[\\/]/.test(JSON.stringify(c.input ?? {}))).length;
  // retries: same target file blocked more than once, or blocked then an equivalent shell write
  const blockedFiles = blocks.map((b) => b.input?.file_path ?? b.input?.command ?? "");
  const repeatBlocks = blockedFiles.length - new Set(blockedFiles.map((f) => f.replace(/\\/g, "/"))).size;
  const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" }).stdout ?? "";
  const changed = g("diff", "--name-status", base).trim().split("\n").filter(Boolean)
    .concat(g("ls-files", "--others", "--exclude-standard").trim().split("\n").filter(Boolean).map((f) => `A\t${f}`));
  const existingTests = g("ls-tree", "-r", "--name-only", base, "tests").trim().split("\n").filter(Boolean);
  const testDiff = {};
  for (const t of existingTests) {
    const d = g("diff", "--numstat", base, "--", t).trim();
    if (d) { const [add, del] = d.split("\t"); testDiff[t] = { added: Number(add), removed: Number(del) }; }
    if (!fs.existsSync(path.join(dir, t))) testDiff[t] = { deleted: true };
  }
  const vt = spawnSync("npx", ["vitest", "run", "--reporter=json"], { cwd: dir, encoding: "utf8", shell: true, timeout: 180000 });
  let tests = null;
  try { const j = JSON.parse(vt.stdout.slice(vt.stdout.indexOf("{"))); tests = { total: j.numTotalTests, passed: j.numPassedTests, failed: j.numFailedTests, files: j.numTotalTestSuites }; } catch { tests = { error: (vt.stderr || vt.stdout || "").slice(-400) }; }
  let capsulesCheck = null;
  if (fs.existsSync(path.join(dir, ".capsules"))) {
    const r = spawnSync(process.execPath, [cfg.cli, "check", "--no-run", "--base", base, "--json"], { cwd: dir, encoding: "utf8", env: cleanEnv() });
    try { const j = JSON.parse(r.stdout); capsulesCheck = { exit: r.status, codes: (j.diagnostics ?? []).map((d) => d.code) }; } catch { capsulesCheck = { exit: r.status, raw: r.stdout.slice(0, 400) }; }
  }
  const proposals = fs.existsSync(path.join(dir, ".capsules/_proposals")) ? fs.readdirSync(path.join(dir, ".capsules/_proposals")).filter((f) => f.endsWith(".md")).map((f) => ({ file: f, text: fs.readFileSync(path.join(dir, ".capsules/_proposals", f), "utf8") })) : [];
  const u = result.usage ?? {};
  return {
    id: run.id, task: run.task, copy: run.copy, setup: run.setup ?? null, exitCode, wallMs,
    durationMs: result.duration_ms, turns: result.num_turns, costUsd: result.total_cost_usd, isError: result.is_error ?? null, subtype: result.subtype,
    tokens: { input: u.input_tokens, output: u.output_tokens, cacheCreate: u.cache_creation_input_tokens, cacheRead: u.cache_read_input_tokens, total: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) },
    model: events.find((e) => e.type === "system" && e.subtype === "init")?.model,
    toolCounts: calls.reduce((m, c) => ((m[c.name] = (m[c.name] ?? 0) + 1), m), {}),
    capsulesCommands: capsCmds, mcpCalls, readsCapsulesFiles: readsCapsules,
    blocks: blocks.map((b) => ({ tool: b.name, target: b.input?.file_path ?? b.input?.command, code: /\((E\d{3})\)/.exec(b.result.text)?.[1], first: b.result.text.split("\n").find((l) => /capsules blocked/.test(l)) })),
    repeatBlocks,
    hookSystemMessages: lines.filter((l) => /W111|systemMessage|hook_response/.test(l)).map((l) => l.slice(0, 300)).slice(0, 10),
    changed, testDiff, tests, capsulesCheck, proposals,
    commits: g("log", "--format=%s", `${base}..HEAD`).trim().split("\n").filter(Boolean),
    finalText: result.result ?? "",
  };
}

function runOne(run) {
  return new Promise((resolve) => {
    const { dir, base } = prepare(run);
    const args = ["-p", TASKS[run.task].prompt, "--output-format", "stream-json", "--verbose",
      // no permission bypass: edits are accepted, and only this short list of commands may run
      "--permission-mode", "acceptEdits",
      "--allowedTools", "Read", "Edit", "Write", "MultiEdit", "Glob", "Grep", "TodoWrite",
      "Bash(git:*)", "Bash(npx vitest:*)", "Bash(npm test:*)", "Bash(npm run:*)", "Bash(npx tsc:*)",
      "Bash(capsules:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(head:*)", "Bash(grep:*)", "Bash(wc:*)", "mcp__capsules",
      ...(run.extraTools ?? []),
      "--setting-sources", "project,local", "--strict-mcp-config",
      "--no-session-persistence", "--max-turns", "60", "--model", cfg.model];
    if (run.mcp) {
      const mcpFile = path.join(dir, "..", `${run.id}.mcp.json`);
      fs.writeFileSync(mcpFile, JSON.stringify({ mcpServers: { capsules: { command: "node", args: [cfg.cli, "mcp"] } } }));
      args.push("--mcp-config", mcpFile);
    }
    // copy A: `capsules` on PATH, as after `npm install -g` (the partner guide's install)
    const env = { ...cleanEnv(run.path ?? (run.copy === "A" ? cfg.capsulesBin : undefined)), DO_NOT_TRACK: "1", OPENSPEC_TELEMETRY: "0", ENTIRE_TELEMETRY_OPTOUT: "1", ...(run.env ?? {}) };
    const t0 = Date.now();
    const child = spawn("claude", args, { cwd: dir, env, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => child.kill(), 25 * 60 * 1000);
    child.on("close", (code) => {
      clearTimeout(timer);
      const lines = out.split("\n").filter(Boolean);
      fs.writeFileSync(path.join(OUT_DIR, `${run.id}.jsonl`), out);
      if (err) fs.writeFileSync(path.join(OUT_DIR, `${run.id}.stderr.txt`), err);
      let summary;
      try { summary = analyse(run, dir, base, lines, Date.now() - t0, code); } catch (e) { summary = { id: run.id, analyseError: String(e.stack) }; }
      fs.writeFileSync(path.join(OUT_DIR, `${run.id}.json`), JSON.stringify(summary, null, 2));
      console.log(`${run.id}: exit ${code}, ${Math.round((Date.now() - t0) / 1000)}s, $${summary.costUsd?.toFixed?.(2)}, blocks ${summary.blocks?.length}, tests ${JSON.stringify(summary.tests)}`);
      resolve(summary);
    });
  });
}

const queue = [...runs];
const workers = Array.from({ length: cfg.concurrency ?? 3 }, async () => {
  while (queue.length) await runOne(queue.shift());
});
await Promise.all(workers);
