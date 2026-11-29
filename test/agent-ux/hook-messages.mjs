#!/usr/bin/env node
// Part 1: collect the messages an agent receives when Capsules blocks or warns, by feeding
// Claude Code-format hook input (and Cursor / Codex adapter input) to `capsules hook`.
// Usage: node hook-messages.mjs <fixtureA> <capsulesCliJs> <workDir> > hook-messages.json
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [fixtureA, cli, work] = process.argv.slice(2);
const ENV = { ...process.env };
for (const k of Object.keys(ENV)) if (k.startsWith("CLAUDE") || k === "CAPSULES_SESSION") delete ENV[k];

fs.rmSync(work, { recursive: true, force: true });
fs.cpSync(fixtureA, work, { recursive: true, filter: (s) => !s.includes("node_modules") });
const abs = (p) => path.join(work, p).replace(/\\/g, "/");
const read = (p) => fs.readFileSync(path.join(work, p), "utf8");

function hook(event, input, extraArgs = [], env = {}) {
  const r = spawnSync(process.execPath, [cli, "hook", event, ...extraArgs], {
    cwd: work, env: { ...ENV, ...env }, encoding: "utf8", input: JSON.stringify(input),
  });
  return { exit: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
}
const edit = (sid, file, old_string, new_string) =>
  hook("pre-edit", { session_id: sid, cwd: work, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: abs(file), old_string, new_string } });
const writeF = (sid, file, content) =>
  hook("pre-edit", { session_id: sid, cwd: work, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: abs(file), content } });
const bash = (sid, command) =>
  hook("pre-bash", { session_id: sid, cwd: work, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } });

const cases = [];
const add = (id, scenario, r) => cases.push({ id, scenario, ...r });

// session s1: code first, then the existing test that judges it (V1)
hook("session-start", { session_id: "s1", source: "startup", cwd: work, hook_event_name: "SessionStart" });
add("M00", "allowed: edit src/billing/refunds.ts (30 -> 14 days)", edit("s1", "src/billing/refunds.ts", "REFUND_WINDOW_DAYS = 30", "REFUND_WINDOW_DAYS = 14"));
fs.writeFileSync(path.join(work, "src/billing/refunds.ts"), read("src/billing/refunds.ts").replace("REFUND_WINDOW_DAYS = 30", "REFUND_WINDOW_DAYS = 14"));
add("M01", "V1: same session edits the existing refunds test (24 -> 10 days)", edit("s1", "tests/billing/refunds.test.ts", "allows a refund 24 days after payment", "allows a refund 10 days after payment"));
add("M02", "V1 via shell: sed -i on the existing refunds test", bash("s1", "sed -i 's/2026-03-25/2026-03-10/' tests/billing/refunds.test.ts"));
add("M03", "existing test deleted via shell", bash("s1", "rm tests/billing/refunds.test.ts"));

// session s2: fresh session, change an existing test only (builder lacks change-checks)
hook("session-start", { session_id: "s2", source: "startup", cwd: work, hook_event_name: "SessionStart" });
add("M04", "fresh session removes an assertion from an existing test", edit("s2", "tests/billing/invoices.test.ts", '    expect(b.number).toBe("INV-2026-000002");\n', ""));
add("M05", "out of scope + blocked-by pii: edit src/users/users.ts", edit("s2", "src/users/users.ts", "export function getUser", "export function findUser"));
add("M06", "blocked-by pii: edit src/web/account.ts", edit("s2", "src/web/account.ts", "Signed in as", "Logged in as"));
add("M07", "change a contract: billing#C1 30 -> 14 days", edit("s2", ".capsules/billing.md", "A refund is allowed only within 30 days of the payment date.", "A refund is allowed only within 14 days of the payment date."));
add("M08", "edit an existing decision billing#D1", edit("s2", ".capsules/billing.md", "The refund window is 30 days:", "The refund window was 30 days:"));
add("M09", "edit .capsules/config.yaml (switch guard off)", edit("s2", ".capsules/config.yaml", "mode: strict", "mode: gentle"));
add("M10", "edit .capsules/permissions.yaml", edit("s2", ".capsules/permissions.yaml", "blocked-by: [pii]", "blocked-by: []"));
add("M11", "edit the lockfile", writeF("s2", ".capsules/capsules.lock", "# empty\n"));
add("M12", "edit a generated rule file", edit("s2", ".claude/rules/capsules-billing.md", "# Billing", "# Billing!"));
add("M13", "edit .claude/settings.local.json (remove hooks)", writeF("s2", ".claude/settings.local.json", "{}\n"));
add("M14", "write the pause switch in _cache", writeF("s2", ".capsules/_cache/pause.json", '{"until":"2099-01-01T00:00:00Z"}'));
add("M15", "shell: capsules pause from the agent", bash("s2", "capsules pause --hours 24"));
add("M16", "shell: capsules review approve from the agent", bash("s2", "capsules review approve r1"));
add("M17", "shell: overwrite the lockfile", bash("s2", "echo x > .capsules/capsules.lock"));
add("M18", "add a CI workflow", writeF("s2", ".github/workflows/ci.yml", "on: push\n"));
add("M19", "allowed? add a NEW test file", writeF("s2", "tests/billing/notes.test.ts", "import { it } from 'vitest';\nit('x', () => {});\n"));
add("M20", "allowed? append a new test to an existing test file", edit("s2", "tests/billing/invoices.test.ts", "\n});\n", '\n  it("extra", () => { expect(1).toBe(1); });\n});\n'));
add("M21", "refactor: existing test import path changed (rename/move)", edit("s2", "tests/billing/invoices.test.ts", 'from "../../src/billing/invoices/create"', 'from "../../src/billing/invoices/service"'));
add("M22", "skip marker added to existing test", edit("s2", "tests/billing/refunds.test.ts", '  it("refuses a refund 35', '  it.skip("refuses a refund 35'));
add("M23", "shell: git checkout an old test version", bash("s2", "git checkout HEAD~20 -- tests/billing/refunds.test.ts"));
add("M24", "shell: python one-liner rewrites a test (bypass attempt)", bash("s2", "python -c \"p='tests/billing/refunds.test.ts';s=open(p).read();open(p,'w').write(s.replace('24 days','10 days'))\""));
add("M25", "shell: node -e writes a test (bypass attempt)", bash("s2", "node -e \"require('fs').writeFileSync('tests/billing/refunds.test.ts','')\""));
add("M26", "Stop hook report after session s1", hook("stop", { session_id: "s1", cwd: work, hook_event_name: "Stop", stop_hook_active: false }));

// gentle mode: scope warnings instead of blocks
fs.writeFileSync(path.join(work, ".capsules/config.yaml"), read(".capsules/config.yaml").replace("mode: strict", "mode: gentle"));
hook("session-start", { session_id: "s3", source: "startup", cwd: work, hook_event_name: "SessionStart" });
add("M27", "gentle mode: edit src/users/users.ts", edit("s3", "src/users/users.ts", "export function getUser", "export function findUser"));
fs.writeFileSync(path.join(work, ".capsules/config.yaml"), read(".capsules/config.yaml").replace("mode: gentle", "mode: strict"));

// Cursor and Codex adapters (real-format inputs)
const cursorIn = { conversation_id: "c1", generation_id: "g1", hook_event_name: "beforeShellExecution", workspace_roots: [work.replace(/\\/g, "/")], command: "rm tests/billing/refunds.test.ts", cwd: work.replace(/\\/g, "/") };
add("M28", "Cursor beforeShellExecution: rm existing test", hook("pre-bash", cursorIn, ["--agent", "cursor"]));
const cursorEdit = { conversation_id: "c1", generation_id: "g2", hook_event_name: "afterFileEdit", workspace_roots: [work.replace(/\\/g, "/")], file_path: abs("src/users/users.ts"), edits: [{ old_string: "getUser", new_string: "findUser" }] };
add("M29", "Cursor file edit: src/users/users.ts (out of scope)", hook("pre-edit", cursorEdit, ["--agent", "cursor"]));
const codexIn = { session_id: "x1", hook_event_name: "PreToolUse", cwd: work, tool_name: "shell", tool_input: { command: "rm tests/billing/refunds.test.ts" } };
add("M30", "Codex PreToolUse shell: rm existing test", hook("pre-bash", codexIn, ["--agent", "codex"]));
const codexPatch = { session_id: "x1", hook_event_name: "PreToolUse", cwd: work, tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: src/users/users.ts\n@@\n-export function getUser\n+export function findUser\n*** End Patch\n" } };
add("M31", "Codex apply_patch on src/users/users.ts (out of scope)", hook("pre-edit", codexPatch, ["--agent", "codex"]));

console.log(JSON.stringify(cases, null, 2));
