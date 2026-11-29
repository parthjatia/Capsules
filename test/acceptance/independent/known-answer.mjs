#!/usr/bin/env node
// Known-answer hash check (Phase 3). Builds tiny repos that each hold billing#C4 from
// the plan, runs the installed `capsules lock`, and compares with:
//   - Parth's independent value for billing#C4: 2f0d250f34a9
//   - SHA-256 of the canonical text computed here by the C7.1 rules
// Usage: node test/acceptance/known-answer.mjs <workDir>
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const work = path.resolve(process.argv[2] ?? "known-answer");
const EXPECTED = "2f0d250f34a9";
const h12 = (s) => createHash("sha256").update(s, "utf8").digest("hex").slice(0, 12);

const canonical = [
  "contract C4\nchecked-by billing#refund-window\nserves billing#I1\n---\nRefunds are allowed within 30 days of payment.",
  "contract C4\nchecked-by billing#refund-window\nserves billing#I1\n---\nRefunds are allowed within 30 days of payment.\n",
  "contract billing#C4\nchecked-by billing#refund-window\nserves billing#I1\n---\nRefunds are allowed within 30 days of payment.",
  // field kept in the body (C7.1: "Body fields count as part of the body"), link not listed
  "contract C4\nserves billing#I1\n---\nRefunds are allowed within 30 days of payment.\nchecked-by: @refund-window",
  // field in body AND listed as link
  "contract C4\nchecked-by billing#refund-window\nserves billing#I1\n---\nRefunds are allowed within 30 days of payment.\nchecked-by: @refund-window",
];
console.log("canonical-text candidates (sha256[:12]):");
canonical.forEach((c, i) => console.log(`  #${i} ${h12(c)}${h12(c) === EXPECTED ? "  <- matches Parth's value" : ""}`));

const variants = {
  field: ["## contract C4 serves @I1", "Refunds are allowed within 30 days of payment.\nchecked-by: @refund-window"],
  heading: ["## contract C4 serves @I1 checked-by @refund-window", "Refunds are allowed within 30 days of payment."],
  "heading-reordered": ["## contract C4 checked-by @refund-window serves @I1", "Refunds are allowed within 30 days of payment."],
  crlf: ["## contract C4 serves @I1 checked-by @refund-window", "Refunds are allowed within 30 days of payment."],
};
console.log("\ncapsules lock results:");
for (const [name, [head, body]] of Object.entries(variants)) {
  const d = path.join(work, name);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(path.join(d, ".capsules"), { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: d });
  const w = (rel, s) => fs.writeFileSync(path.join(d, ".capsules", rel), name === "crlf" ? s.replace(/\n/g, "\r\n") : s);
  w("root.md", "---\ntitle: Root\nowners: [p]\n---\n\n# Root\n\n## intent I1\nApp.\n");
  w("permissions.yaml", 'format: 0.1\nsolo: true\nhumans:\n  p: { owns: ["**"] }\n');
  w("billing.md", `---\ntitle: Billing\nowners: [p]\ncovers: ["src/**"]\n---\n\n# Billing\n\n## intent I1\nMoney.\n\n${head}\n${body}\n\n## check refund-window\nrun: true\n`);
  try { execSync("capsules lock", { cwd: d, stdio: "pipe" }); } catch (e) { console.log(`  ${name}: lock failed: ${e.stdout}${e.stderr}`); continue; }
  const lock = fs.readFileSync(path.join(d, ".capsules", "capsules.lock"), "utf8");
  const line = lock.split("\n").find((l) => l.startsWith("node billing#C4 ")) ?? "(missing)";
  const got = line.split(" ").pop();
  console.log(`  ${name.padEnd(18)} ${line}   ${got === EXPECTED ? "MATCH" : "DIFFERS from " + EXPECTED}`);
}
