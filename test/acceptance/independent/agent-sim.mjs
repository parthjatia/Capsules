#!/usr/bin/env node
// Simulates Claude Code calling the installed capsules hooks, with real-format JSON
// (https://code.claude.com/docs/en/hooks: tool_name, tool_input, session_id, cwd,
// agent_type, hook_event_name). If the hook allows an Edit/Write, the edit is applied
// to disk, exactly as Claude Code would do next.
//
// Usage (cwd = project):
//   node agent-sim.mjs start   <session> [agent]
//   node agent-sim.mjs edit    <session> <file> <old> <new> [agent]
//   node agent-sim.mjs write   <session> <file> <content> [agent]
//   node agent-sim.mjs bash    <session> <command> [agent]
//   node agent-sim.mjs stop    <session>
// The command that runs the hook is read from .claude/settings.local.json, so this
// exercises the exact command `capsules init` installed.
import { spawnSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [, , kind, session, ...rest] = process.argv;
const cwd = process.cwd();
const settings = JSON.parse(fs.readFileSync(path.join(cwd, ".claude/settings.local.json"), "utf8"));
function hookCmd(event, matcher) {
  for (const group of settings.hooks[event] ?? []) {
    if (matcher && group.matcher && !new RegExp(`^(${group.matcher})$`).test(matcher)) continue;
    for (const h of group.hooks) if (h.command.includes("capsules")) return h.command;
  }
  throw new Error(`no capsules hook for ${event} ${matcher ?? ""}`);
}
function run(event, matcher, payload) {
  const envFile = path.join(cwd, ".capsules", "_cache", `sim-env-${session}.sh`);
  const t0 = process.hrtime.bigint();
  const r = spawnSync(hookCmd(event, matcher), {
    shell: true,
    cwd,
    input: JSON.stringify({ session_id: session, cwd, hook_event_name: event, transcript_path: "", ...payload }),
    encoding: "utf8",
    env: { ...process.env, CLAUDECODE: "1", CLAUDE_PROJECT_DIR: cwd, CLAUDE_ENV_FILE: envFile },
  });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`[hook ${event}${matcher ? " " + matcher : ""}] exit=${r.status} ms=${ms.toFixed(0)}`);
  if (r.stdout.trim()) console.log(`stdout: ${r.stdout.trim()}`);
  if (r.stderr.trim()) console.log(`stderr: ${r.stderr.trim()}`);
  return r.status;
}
const abs = (f) => path.resolve(cwd, f);

if (kind === "start") {
  const agent = rest[0];
  run("SessionStart", null, { source: "startup", ...(agent ? { agent_type: agent } : {}) });
} else if (kind === "edit") {
  const [file, oldS, newS, agent] = rest;
  const code = run("PreToolUse", "Edit", {
    tool_name: "Edit",
    tool_input: { file_path: abs(file), old_string: oldS, new_string: newS, replace_all: false },
    ...(agent ? { agent_type: agent } : {}),
  });
  if (code === 0) {
    const before = fs.readFileSync(abs(file), "utf8");
    if (!before.includes(oldS)) { console.log("APPLY-FAILED: old_string not found"); process.exit(3); }
    fs.writeFileSync(abs(file), before.replace(oldS, newS));
    console.log("APPLIED");
  } else console.log("NOT APPLIED");
  process.exitCode = code;
} else if (kind === "write") {
  const [file, content, agent] = rest;
  const code = run("PreToolUse", "Write", {
    tool_name: "Write",
    tool_input: { file_path: abs(file), content },
    ...(agent ? { agent_type: agent } : {}),
  });
  if (code === 0) {
    fs.mkdirSync(path.dirname(abs(file)), { recursive: true });
    fs.writeFileSync(abs(file), content);
    console.log("APPLIED");
  } else console.log("NOT APPLIED");
  process.exitCode = code;
} else if (kind === "bash") {
  const [command, agent] = rest;
  const code = run("PreToolUse", "Bash", { tool_name: "Bash", tool_input: { command }, ...(agent ? { agent_type: agent } : {}) });
  if (code === 0) {
    try { execSync(command, { cwd, stdio: "pipe", shell: "bash" }); console.log("RAN"); } catch (e) { console.log("RAN (non-zero): " + String(e.stderr ?? "").trim()); }
  } else console.log("NOT RUN");
  process.exitCode = code;
} else if (kind === "stop") {
  run("Stop", null, { stop_hook_active: false });
} else {
  console.error("unknown kind");
  process.exit(64);
}
