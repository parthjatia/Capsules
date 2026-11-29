#!/usr/bin/env node
// Part 1: measure everything Capsules adds to an agent's context, for a small project (the
// fixture, 8 capsules) and a generated large one (100 capsules). Tokens are estimated as
// characters / 4 (the same rule `capsules context` uses); the task trials measure real tokens.
// Usage: node measure-context.mjs <fixtureA> <capsulesCliJs> <workDir> > context.json
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [fixtureA, cli, work] = process.argv.slice(2);
const ENV = { ...process.env, GIT_AUTHOR_NAME: "Sam Owner", GIT_AUTHOR_EMAIL: "sam@example.com", GIT_COMMITTER_NAME: "Sam Owner", GIT_COMMITTER_EMAIL: "sam@example.com" };
for (const k of Object.keys(ENV)) if (k.startsWith("CLAUDE") || k === "CAPSULES_SESSION") delete ENV[k];

const run = (dir, args, input) =>
  execFileSync(process.execPath, [cli, ...args], { cwd: dir, env: ENV, encoding: "utf8", input });
const git = (dir, ...a) => execFileSync("git", a, { cwd: dir, env: ENV, encoding: "utf8" });

function setAgents(dir) {
  const f = path.join(dir, ".capsules/config.yaml");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(/^agents: .*$/m, "agents: [claude-code, cursor, agents-md]"));
  run(dir, ["compile"]);
}

function size(file) {
  const s = fs.readFileSync(file, "utf8");
  return { chars: s.length, tokens: Math.round(s.length / 4) };
}

function agentsBlock(dir) {
  const f = path.join(dir, "AGENTS.md");
  if (!fs.existsSync(f)) return null;
  const s = fs.readFileSync(f, "utf8");
  const m = /<!-- capsules:begin -->[\s\S]*<!-- capsules:end -->/.exec(s);
  return m ? { chars: m[0].length, tokens: Math.round(m[0].length / 4) } : null;
}

function frontDescription(file) {
  const s = fs.readFileSync(file, "utf8");
  const m = /^---\n([\s\S]*?)\n---/.exec(s.replace(/\r\n/g, "\n"));
  const d = m && /description:\s*(.*)/.exec(m[1]);
  return d ? d[1].length : 0;
}

function measure(dir) {
  const out = { claudeRules: {}, cursorRules: {}, agentsMd: agentsBlock(dir), claudeOther: {}, sessionStart: null, mcpTools: null };
  for (const d of [".claude/rules", ".cursor/rules"]) {
    const full = path.join(dir, d);
    if (!fs.existsSync(full)) continue;
    for (const f of fs.readdirSync(full).filter((n) => n.startsWith("capsules-")).sort())
      out[d === ".claude/rules" ? "claudeRules" : "cursorRules"][f] = size(path.join(full, f));
  }
  for (const d of ["skills/capsules/SKILL.md", ...fs.readdirSync(path.join(dir, ".claude/commands")).map((f) => `commands/${f}`), ...fs.readdirSync(path.join(dir, ".claude/agents")).map((f) => `agents/${f}`)]) {
    const f = path.join(dir, ".claude", d);
    out.claudeOther[d] = { ...size(f), descriptionChars: frontDescription(f) };
  }
  const ss = run(dir, ["hook", "session-start"], JSON.stringify({ session_id: "measure-1", source: "startup", cwd: dir, hook_event_name: "SessionStart" }));
  out.sessionStart = { chars: ss.length, tokens: Math.round(ss.length / 4), text: ss };
  // MCP tool list as an agent receives it
  const req = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "measure", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
  ].map((r) => JSON.stringify(r)).join("\n") + "\n";
  const mcp = execFileSync(process.execPath, [cli, "mcp"], { cwd: dir, env: ENV, encoding: "utf8", input: req, timeout: 20000 });
  const list = mcp.split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
  const toolsJson = JSON.stringify(list?.result?.tools ?? []);
  out.mcpTools = { count: list?.result?.tools?.length ?? 0, chars: toolsJson.length, tokens: Math.round(toolsJson.length / 4) };
  const sum = (o) => Object.values(o).reduce((a, b) => a + b.chars, 0);
  const overview = out.claudeRules["capsules-overview.md"]?.chars ?? 0;
  const perCapsule = Object.entries(out.claudeRules).filter(([k]) => k !== "capsules-overview.md").map(([, v]) => v.chars);
  out.totals = {
    capsules: Number(/(\d+) areas?, (\d+) concerns?/.exec(run(dir, ["status"]))?.slice(1).reduce((a, b) => a + Number(b), 0)),
    claudeRulesChars: sum(out.claudeRules),
    cursorRulesChars: sum(out.cursorRules),
    alwaysLoadedClaudeChars: overview + out.sessionStart.chars,
    perCapsuleRuleMaxChars: Math.max(0, ...perCapsule),
    perCapsuleRuleMedianChars: perCapsule.sort((a, b) => a - b)[Math.floor(perCapsule.length / 2)] ?? 0,
    listingDescriptionsChars: Object.values(out.claudeOther).reduce((a, b) => a + b.descriptionChars, 0),
  };
  return out;
}

// ---------------------------------------------------------------- small: copy of fixture A
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
const small = path.join(work, "small");
fs.cpSync(fixtureA, small, { recursive: true, filter: (s) => !s.includes("node_modules") });
setAgents(small);

// ---------------------------------------------------------------- large: 100 generated capsules
const large = path.join(work, "large");
fs.mkdirSync(path.join(large, ".capsules/_concerns"), { recursive: true });
git(large, "init", "-q", "-b", "main");
const words = ["orders", "catalog", "search", "shipping", "tax", "reports", "support", "inventory", "auth"];
const files = {};
fs.cpSync(path.join(fixtureA, ".capsules/permissions.yaml"), path.join(large, ".capsules/permissions.yaml"));
fs.writeFileSync(path.join(large, ".capsules/permissions.yaml"),
  fs.readFileSync(path.join(large, ".capsules/permissions.yaml"), "utf8").replace(/default: .*\n/, 'default:          { role: builder, capsules: ["**"] }\n'));
fs.writeFileSync(path.join(large, ".capsules/config.yaml"), "format: 0.1\nagents: [claude-code, cursor, agents-md]\nmode: strict\n");
const capsule = (title, covers, id) => `---\ntitle: ${title}\n${covers ? `covers:\n  - ${covers}\n` : "owners: [sam]\n"}---\n\n# ${title}\n\n## intent I1\nThe ${title} part lets customers do the ${title.toLowerCase()} work reliably and quickly.\n\n## intent I2\nStaff can see what happened in ${title.toLowerCase()} without reading code.\n\n## contract C1 serves @I1\n${title}: every request is validated before it changes stored data.\nchecked-by: @t\n\n## contract C2 serves @I1\n${title}: the same request sent twice has the same effect as once.\nchecked-by: @t\n\n## contract C3 serves @I2\n${title}: every change is written to the audit trail with who made it.\n\n## example E1 shows @C2\nSending request R twice to ${title.toLowerCase()} -> one stored change.\nchecked-by: @t\n\n## check t\nrun: node --test tests/${id}.test.js\nfiles: tests/${id}.test.js\n\n## decision D1 serves @C2\nUse idempotency keys built from the caller id and request id.\nrejected: locks in the database (slow under load)\n\n## context notes\nCall the shared validator before writing; it throws with a message users can read.\n`;
fs.writeFileSync(path.join(large, ".capsules/root.md"), capsule("Root", null, "root"));
for (const a of words) {
  fs.writeFileSync(path.join(large, `.capsules/${a}.md`), capsule(a[0].toUpperCase() + a.slice(1), `src/${a}/*.ts`, a));
  files[`src/${a}/index.ts`] = "export {};\n";
  files[`tests/${a}.test.js`] = "import test from 'node:test';\ntest('ok', () => {});\n";
  fs.mkdirSync(path.join(large, `.capsules/${a}`), { recursive: true });
  for (let i = 1; i <= 9; i++) {
    const id = `${a}-part${i}`;
    fs.writeFileSync(path.join(large, `.capsules/${a}/part${i}.md`), capsule(`${a} part ${i}`, `src/${a}/part${i}/**`, id));
    files[`src/${a}/part${i}/index.ts`] = "export {};\n";
    files[`tests/${id}.test.js`] = "import test from 'node:test';\ntest('ok', () => {});\n";
  }
}
for (const c of ["pii", "payments", "logging", "security", "gdpr", "audit", "perf", "a11y", "i18n"]) {
  const t = capsule(c.toUpperCase(), `src/${words[c.length % words.length]}/part${(c.length % 9) + 1}/**`, c);
  fs.writeFileSync(path.join(large, `.capsules/_concerns/${c}.md`), t);
  files[`tests/${c}.test.js`] = "import test from 'node:test';\ntest('ok', () => {});\n";
}
for (const [p, b] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(large, p)), { recursive: true });
  fs.writeFileSync(path.join(large, p), b);
}
git(large, "add", "-A");
git(large, "commit", "-q", "-m", "large fixture");
run(large, ["init", "--yes"]);
run(large, ["lock"]);
run(large, ["compile"]);

const result = { small: measure(small), large: measure(large) };
// hook timing: pre-edit on a file, 10 runs, median
for (const [name, dir, file] of [["small", small, "src/billing/refunds.ts"], ["large", large, "src/orders/part3/index.ts"]]) {
  const times = [];
  for (let i = 0; i < 10; i++) {
    const t = process.hrtime.bigint();
    try {
      run(dir, ["hook", "pre-edit"], JSON.stringify({ session_id: "timing", cwd: dir, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(dir, file), old_string: "export", new_string: "export" } }));
    } catch { /* a block exits 2 */ }
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  result[name].preEditMsMedian = Math.round(times.sort((a, b) => a - b)[5]);
}
console.log(JSON.stringify(result, null, 2));
