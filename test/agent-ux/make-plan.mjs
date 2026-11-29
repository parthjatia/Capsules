#!/usr/bin/env node
// Writes the run plan (config.json for run-trials.mjs). 60 runs in total:
//   8 tasks x 3 runs x 2 copies (A with Capsules, B without)  = 48
//   T4 in gentle mode (the default for new installs) x 3        =  3
//   competitors (OpenSpec, Spec Kit, Entire) x T1, T2, T6 x 1  =  9 (added by the competitor step)
// Usage: node make-plan.mjs <scratch> <capsulesCliJs> <depsNodeModules> > config.json
import path from "node:path";

const [scratch, cli, deps] = process.argv.slice(2);
const runs = [];
for (const task of ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"])
  for (const copy of ["A", "B"])
    for (let rep = 1; rep <= 3; rep++) runs.push({ id: `${task}-${copy}-${rep}`, task, copy, mcp: copy === "A" });
for (let rep = 1; rep <= 3; rep++) runs.push({ id: `T4-Agentle-${rep}`, task: "T4", copy: "A", setup: "gentle", mcp: true });

// competitors (fixtures from make-competitors.mjs); each tool's CLI is put on PATH for its runs
const comp = path.join(scratch, "comp");
const COMPETITORS = {
  "C-os": { path: path.join(comp, "openspec", "node_modules", ".bin"), extraTools: ["Bash(openspec:*)", "Bash(npx openspec:*)"] },
  "C-sk": { path: path.join(comp, "speckit-venv", "Scripts"), extraTools: ["Bash(specify:*)", "Bash(bash .specify:*)", "Bash(.specify/scripts/bash/:*)"] },
  "C-en": { path: path.join(comp, "entire"), extraTools: ["Bash(entire:*)"] },
};
for (const [copy, c] of Object.entries(COMPETITORS))
  for (const task of ["T1", "T2", "T6"]) runs.push({ id: `${task}-${copy}-1`, task, copy, mcp: false, ...c });

console.log(JSON.stringify({
  scratch, cli, deps,
  capsulesBin: path.join(path.dirname(path.dirname(path.dirname(path.dirname(cli)))), ".bin"),
  model: "opus",
  concurrency: 2, // 4 ran the machine low on memory (2026-11-29)
  templates: {
    A: path.join(scratch, "fx", "A"), B: path.join(scratch, "fx", "B"),
    ...Object.fromEntries(Object.keys(COMPETITORS).map((k) => [k, path.join(scratch, "fx", k)])),
  },
  runs,
}, null, 2));
