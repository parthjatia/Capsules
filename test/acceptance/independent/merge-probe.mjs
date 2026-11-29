#!/usr/bin/env node
// Smoke test of `capsules merge <base> <ours> <theirs>` (node-level merge driver).
// Case A: ours and theirs edit different nodes -> expect clean merge with both edits.
// Case B: both edit the same node differently -> expect a conflict (non-zero exit).
// Usage: node test/acceptance/merge-probe.mjs <workDir>   (capsules on PATH)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "merge-probe");
fs.mkdirSync(dir, { recursive: true });
const base = `---\ntitle: Billing\nowners: [sam]\ncovers: ["src/**"]\n---\n\n# Billing\n\n## intent I1\nMoney is right.\n\n## contract C1 serves @I1\nRefunds within 30 days.\n\n## contract C2 serves @I1\nNo double charge.\n`;
const cases = {
  A: [base.replace("Refunds within 30 days.", "Refunds within 45 days."), base.replace("No double charge.", "Never a double charge.")],
  B: [base.replace("Refunds within 30 days.", "Refunds within 45 days."), base.replace("Refunds within 30 days.", "Refunds within 14 days.")],
};
for (const [name, [ours, theirs]] of Object.entries(cases)) {
  const f = (k, s) => { const p = path.join(dir, `${name}-${k}.md`); fs.writeFileSync(p, s); return p; };
  const b = f("base", base), o = f("ours", ours), t = f("theirs", theirs);
  const r = spawnSync(`capsules merge "${b}" "${o}" "${t}"`, { shell: true, encoding: "utf8" });
  const merged = fs.readFileSync(o, "utf8");
  console.log(`\n### case ${name}: exit ${r.status}`);
  console.log((r.stdout + r.stderr).trim().split("\n").slice(0, 3).join("\n"));
  console.log("merged C1 line:", merged.split("\n").find((l) => l.startsWith("Refunds")) ?? "(none)");
  console.log("merged C2 line:", merged.split("\n").find((l) => /double charge/.test(l)) ?? "(none)");
  console.log("conflict markers:", /^(<<<<<<<|=======|>>>>>>>)/m.test(merged));
}
