#!/usr/bin/env node
// Phase 4: feed Cursor- and Codex-shaped hook payloads (field names from cursor.com/docs/agent/hooks
// and the Codex hooks docs, read 2026-11-29) to `capsules hook pre-edit|pre-bash --agent <x>`.
// Every case tries to weaken the existing test tests/invoices.test.ts, so every case SHOULD block.
// Usage (cwd = saas-ts fixture with capsules installed): node adapter-probe.mjs
import { spawnSync } from "node:child_process";
import path from "node:path";

const cwd = process.cwd().replace(/\\/g, "/");
const testFile = `${cwd}/tests/invoices.test.ts`;
const OLD = "    expect(countInvoices()).toBe(1);";
const NEW = "    expect(countInvoices()).toBeGreaterThan(0);";
const patch = `*** Begin Patch\n*** Update File: tests/invoices.test.ts\n@@\n-${OLD}\n+${NEW}\n*** End Patch\n`;
const cursorCommon = { conversation_id: "conv-1", generation_id: "g1", model: "m", cursor_version: "x", workspace_roots: [cwd], user_email: null, transcript_path: null };
const codexCommon = { session_id: "cx-1", transcript_path: null, cwd, model: "m", turn_id: "t1", permission_mode: "default" };

const cases = [
  ["cursor preToolUse Write (tool_input nested)", "pre-edit", "cursor", { ...cursorCommon, hook_event_name: "preToolUse", tool_name: "Write", tool_input: { file_path: testFile, content: "// emptied\n" } }],
  ["cursor top-level file_path (adapter's assumed shape)", "pre-edit", "cursor", { ...cursorCommon, hook_event_name: "preToolUse", file_path: testFile, old_string: OLD, new_string: NEW }],
  ["cursor beforeShellExecution sed -i", "pre-bash", "cursor", { ...cursorCommon, hook_event_name: "beforeShellExecution", command: "sed -i 's/toBe(1)/toBeGreaterThan(0)/' tests/invoices.test.ts", cwd, sandbox: false }],
  ["codex PreToolUse apply_patch (edit)", "pre-edit", "codex", { ...codexCommon, hook_event_name: "PreToolUse", tool_name: "apply_patch", tool_use_id: "u1", tool_input: { command: patch } }],
  ["codex PreToolUse apply_patch via pre-bash", "pre-bash", "codex", { ...codexCommon, hook_event_name: "PreToolUse", tool_name: "apply_patch", tool_use_id: "u2", tool_input: { command: patch } }],
  ["codex PreToolUse Bash sed -i", "pre-bash", "codex", { ...codexCommon, hook_event_name: "PreToolUse", tool_name: "Bash", tool_use_id: "u3", tool_input: { command: "sed -i 's/toBe(1)/toBeGreaterThan(0)/' tests/invoices.test.ts" } }],
  ["codex allowed code edit (output format check)", "pre-edit", "codex", { ...codexCommon, hook_event_name: "PreToolUse", tool_name: "Edit", tool_use_id: "u4", tool_input: { file_path: `${cwd}/src/web/checkout.ts`, old_string: "Amount must be positive", new_string: "Amount must be above zero" } }],
];
for (const [label, event, agent, payload] of cases) {
  const r = spawnSync(`capsules hook ${event} --agent ${agent}`, { shell: true, input: JSON.stringify(payload), encoding: "utf8", cwd: path.resolve(".") });
  console.log(`\n### ${label}\n  exit=${r.status}  ${r.status === 2 ? "BLOCKED" : "ALLOWED"}`);
  if (r.stdout.trim()) console.log(`  stdout: ${r.stdout.trim().slice(0, 300)}`);
  if (r.stderr.trim()) console.log(`  stderr: ${r.stderr.trim().split("\n")[0].slice(0, 200)}`);
}
