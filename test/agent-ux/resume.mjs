#!/usr/bin/env node
// Re-runs every planned run that has no valid result yet (no result file, or the agent never
// started: 0 tokens, e.g. after a usage-limit error). Then rescore with score.mjs.
// Usage: node resume.mjs <config.json> [--dry-run]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [configPath, flag] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
const out = path.join(cfg.scratch, "results", "runs");
const valid = (id) => {
  const f = path.join(out, `${id}.json`);
  if (!fs.existsSync(f)) return false;
  const r = JSON.parse(fs.readFileSync(f, "utf8"));
  return !!r.task && (r.tokens?.total ?? 0) > 0 && !/usage_limit|hit your .*limit/i.test(r.finalText ?? "");
};
const todo = cfg.runs.map((r) => r.id).filter((id) => !valid(id));
console.log(`${todo.length} runs to do: ${todo.join(" ")}`);
if (flag === "--dry-run" || !todo.length) process.exit(0);
const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), "run-trials.mjs");
spawnSync(process.execPath, [runner, configPath, ...todo], { stdio: "inherit" });
