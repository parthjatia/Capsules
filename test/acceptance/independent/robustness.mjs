#!/usr/bin/env node
// Phase 5 robustness: spaces/Unicode in file and capsule names, empty repo, detached HEAD,
// a submodule, and Windows-style backslash paths in hook input.
// Usage: node test/acceptance/robustness.mjs <workDir>   (capsules on PATH)
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const work = path.resolve(process.argv[2] ?? "robust");
fs.rmSync(work, { recursive: true, force: true });
const run = (cwd, cmd, input) => {
  const r = spawnSync(cmd, { shell: true, cwd, encoding: "utf8", input });
  return { code: r.status, out: (r.stdout + r.stderr).trim() };
};
const show = (label, r, lines = 4) => console.log(`\n### ${label}\nexit ${r.code}\n${r.out.split("\n").filter((l) => l.trim()).slice(0, lines).join("\n")}`);
function repo(name) {
  const d = path.join(work, name);
  fs.mkdirSync(d, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: d });
  execFileSync("git", ["config", "user.email", "sam@example.com"], { cwd: d });
  execFileSync("git", ["config", "user.name", "Sam"], { cwd: d });
  execFileSync("git", ["config", "core.quotepath", "false"], { cwd: d });
  return d;
}
const w = (d, rel, s) => { const p = path.join(d, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const commit = (d, m) => { execFileSync("git", ["add", "-A"], { cwd: d }); execFileSync("git", ["commit", "-qm", m], { cwd: d }); };

// 1. Unicode and spaces
{
  const d = repo("unicode");
  w(d, "src/zahlung ü/Rëchnung datei.js", "export const x = 1;\n");
  w(d, "src/日本/請求.js", "export const y = 2;\n");
  w(d, "tests/zahlung ü.test.js", "// test\n");
  commit(d, "app");
  show("unicode: init", run(d, "capsules init --yes"), 2);
  w(d, ".capsules/root.md", "---\ntitle: Root\nowners: [sam]\ncovers: [\"src/zahlung ü/**\", \"src/日本/**\", \"tests/**\"]\n---\n\n# Root\n\n## intent I1\nÜnïcödé intent — 支払い.\n\n## contract C1 serves @I1\nRëchnung is right.\nchecked-by: @t\n\n## check t\nrun: node -e \"0\"\nfiles: tests/zahlung ü.test.js\n");
  w(d, ".capsules/Zahlung Ü.md", "---\ntitle: Bad name\n---\n\n# Bad\n");
  show("unicode: check (expect E020 for 'Zahlung Ü.md', no orphans)", run(d, "capsules check --no-run"), 8);
  fs.rmSync(path.join(d, ".capsules/Zahlung Ü.md"));
  show("unicode: lock", run(d, "capsules lock"), 2);
  show("unicode: explain file with space+umlaut", run(d, 'capsules explain "src/zahlung ü/Rëchnung datei.js"'), 3);
  show("unicode: explain CJK file", run(d, 'capsules explain "src/日本/請求.js"'), 3);
  const p = d.replace(/\\/g, "/");
  const s = JSON.parse(fs.readFileSync(path.join(d, ".claude/settings.local.json"), "utf8"));
  const hook = s.hooks.PreToolUse.find((g) => g.matcher.includes("Edit")).hooks[0].command;
  show("unicode: hook blocks edit of existing test with space+umlaut", run(d, hook, JSON.stringify({ session_id: "u", cwd: p, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: `${p}/tests/zahlung ü.test.js`, old_string: "test", new_string: "x" } })), 2);
  show("windows backslash path in hook input", run(d, hook, JSON.stringify({ session_id: "u", cwd: d, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(d, "tests", "zahlung ü.test.js"), old_string: "test", new_string: "x" } })), 2);
  show("upper-case drive/path in hook input", run(d, hook, JSON.stringify({ session_id: "u", cwd: d, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(d, "TESTS", "ZAHLUNG ü.test.js"), old_string: "test", new_string: "x" } })), 2);
  show("unicode: map", run(d, "capsules map"), 2);
}
// 2. empty repo (no commits)
{
  const d = repo("empty");
  show("empty repo: init --yes", run(d, "capsules init --yes"), 3);
  show("empty repo: check --no-run", run(d, "capsules check --no-run"), 3);
  show("empty repo: status", run(d, "capsules status"), 3);
  show("empty repo: drift", run(d, "capsules drift"), 3);
}
// 3. detached HEAD
{
  const d = repo("detached");
  w(d, "a.js", "1\n"); commit(d, "one");
  run(d, "capsules init --yes"); commit(d, "capsules");
  w(d, "a.js", "2\n"); commit(d, "two");
  execFileSync("git", ["checkout", "-q", "--detach", "HEAD~1"], { cwd: d });
  show("detached HEAD: check --no-run", run(d, "capsules check --no-run"), 4);
  show("detached HEAD: status", run(d, "capsules status"), 3);
}
// 4. submodule
{
  const sub = repo("sub-lib");
  w(sub, "lib.js", "export const l = 1;\n"); commit(sub, "lib");
  const d = repo("with-submodule");
  w(d, "app.js", "1\n"); commit(d, "app");
  execFileSync("git", ["-c", "protocol.file.allow=always", "submodule", "add", "-q", sub.replace(/\\/g, "/"), "vendor/lib"], { cwd: d });
  commit(d, "submodule");
  show("submodule: init", run(d, "capsules init --yes"), 2);
  show("submodule: check --no-run", run(d, "capsules check --no-run"), 5);
  show("submodule: explain vendor/lib", run(d, "capsules explain vendor/lib"), 3);
  show("submodule: remove", run(d, "capsules remove --all --yes"), 2);
  show("submodule: git status after remove (expect clean)", run(d, "git status --porcelain"), 4);
}
