#!/usr/bin/env node
// Phase 5: generate a repo with 5,000 files and 200 capsules, then time init, lock,
// check --no-run, drift, map and 50 pre-edit hook calls (median and worst).
// Usage: node test/acceptance/perf.mjs <workDir>   (capsules on PATH)
import { execFileSync, execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "perf-repo");
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(root, { recursive: true });
const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "pipe" });
git("init", "-q", "-b", "main");
git("config", "user.email", "sam@example.com");
git("config", "user.name", "Sam");

// 20 areas x 10 modules x 25 files = 5,000 files; 20 area + 160 child + 20 concern = 200 capsules
const AREAS = 20, MODS = 10, FILES = 25;
for (let a = 0; a < AREAS; a++)
  for (let m = 0; m < MODS; m++)
    for (let f = 0; f < FILES; f++) {
      const dir = path.join(root, "src", `area${a}`, `mod${m}`);
      fs.mkdirSync(dir, { recursive: true });
      const isTest = f === 0;
      fs.writeFileSync(path.join(dir, isTest ? `f${f}.test.js` : `f${f}.js`),
        isTest ? `import { v } from "./f1.js";\nif (v() !== 1) throw new Error("x");\n` : `export function v() {\n  return ${f === 1 ? 1 : f};\n}\n`);
    }
fs.writeFileSync(path.join(root, "package.json"), '{ "name": "perf", "private": true }\n');
git("add", "-A");
git("commit", "-qm", "app");
const tracked = execSync("git ls-files", { cwd: root }).toString().trim().split("\n").length;

function time(label, cmd, opts = {}) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync(cmd, { shell: true, cwd: root, encoding: "utf8", ...opts });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`${label.padEnd(28)} ${ms.toFixed(0).padStart(7)} ms   exit ${r.status}${r.status && r.status > 1 ? "  " + (r.stderr || r.stdout).slice(0, 200) : ""}`);
  return { ms, r };
}
console.log(`repo: ${tracked} tracked files`);
time("capsules init --yes", "capsules init --yes");

// write 200 capsules (replace starter root)
const cap = (rel, s) => { const p = path.join(root, ".capsules", rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
cap("root.md", `---\ntitle: Perf\nowners: [sam]\ncovers: ["package.json"]\n---\n\n# Perf\n\n## intent I1\nPerf app.\n\n## contract C1 serves @I1\nEverything builds.\n`);
let capsules = 1;
for (let a = 0; a < AREAS; a++) {
  cap(`area${a}.md`, `---\ntitle: Area ${a}\nowners: [sam]\ncovers: ["src/area${a}/**"]\n---\n\n# Area ${a}\n\n## intent I1\nArea ${a}.\n\n## contract C1 serves @I1\nArea ${a} works.\nchecked-by: @t\n\n## check t\nrun: node -e "0"\nfiles: src/area${a}/mod0/f0.test.js\n\n## decision D1 serves @C1\nKeep it simple.\nrejected: a microservice per module\n`);
  capsules++;
  for (let m = 0; m < 8; m++) {
    cap(`area${a}/mod${m}.md`, `---\ntitle: Mod ${a}.${m}\nowners: [sam]\ncovers: ["src/area${a}/mod${m}/**"]\n---\n\n# Mod\n\n## intent I1\nModule ${m}.\n\n## contract C1 serves @I1\nModule ${m} returns numbers.\n\n## example E1 shows @C1\nv() -> 1.\n\n## context c derived-from @area${a}#D1\nNote. {{ @C1 }}\n\n## code v implements @C1\nsrc/area${a}/mod${m}/f1.js#v\n`);
    capsules++;
  }
  if (capsules < 200) { cap(`_concerns/k${a}.md`, `---\ntitle: K${a}\nowners: [sam]\ncovers: ["src/area${a}/mod9/**", "src/area${(a + 1) % AREAS}/mod8/**"]\n---\n\n# K${a}\n\n## intent I1\nConcern ${a}.\n\n## contract C1 serves @I1\nConcern rule ${a}.\n`); capsules++; }
}
fs.writeFileSync(path.join(root, ".capsules", "permissions.yaml"),
  fs.readFileSync(path.join(root, ".capsules", "permissions.yaml"), "utf8").replace(/^  sam: .*$/m, '  sam: { emails: ["sam@example.com"], owns: ["**"] }'));
console.log(`capsules written: ${capsules}`);
time("capsules lock", "capsules lock");
time("capsules compile", "capsules compile");
time("capsules check --no-run", "capsules check --no-run");
git("add", "-A"); git("commit", "-qm", "capsules");
fs.appendFileSync(path.join(root, "src/area3/mod2/f5.js"), "// change\n");
time("capsules check --no-run (diff)", "capsules check --no-run");
time("capsules drift", "capsules drift");
time("capsules map", "capsules map");
time("capsules status", "capsules status");

const settings = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.local.json"), "utf8"));
const hookCmd = settings.hooks.PreToolUse.find((g) => g.matcher.includes("Edit")).hooks[0].command;
const bashCmd = settings.hooks.PreToolUse.find((g) => g.matcher === "Bash").hooks[0].command;
const p = root.replace(/\\/g, "/");
function bench(label, cmd, payloadFn, n = 50) {
  const xs = [];
  for (let i = 0; i < n; i++) {
    const t0 = process.hrtime.bigint();
    spawnSync(cmd, { shell: true, cwd: root, input: JSON.stringify(payloadFn(i)), encoding: "utf8" });
    xs.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  const s = [...xs].sort((a, b) => a - b);
  const med = s[Math.floor(n / 2)], worst = s[n - 1], first = xs[0];
  console.log(`${label.padEnd(28)} median ${med.toFixed(0)} ms, worst ${worst.toFixed(0)} ms, first ${first.toFixed(0)} ms (n=${n})${med > 300 ? "  > 300 ms target" : ""}`);
}
bench("hook pre-edit (code file)", hookCmd, (i) => ({ session_id: "perf", cwd: p, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: `${p}/src/area${i % 20}/mod1/f2.js`, old_string: "return 2;", new_string: "return 2;" } }));
bench("hook pre-edit (existing test)", hookCmd, (i) => ({ session_id: "perf2", cwd: p, hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: `${p}/src/area${i % 20}/mod0/f0.test.js`, old_string: "x", new_string: "y" } }));
bench("hook pre-bash", bashCmd, () => ({ session_id: "perf", cwd: p, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls src" } }));
