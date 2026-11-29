#!/usr/bin/env node
// Phase 4: drive `capsules mcp` over stdio with MCP JSON-RPC (newline-delimited, per the
// MCP stdio transport spec), call every tool it lists, then send malformed input.
// Usage (cwd = fixture project): node mcp-probe.mjs
import { spawn } from "node:child_process";

const child = spawn("capsules", ["mcp"], { shell: true, stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const waiters = new Map();
const stray = [];
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { stray.push(line); continue; }
    if (msg.id !== undefined && waiters.has(msg.id)) { waiters.get(msg.id)(msg); waiters.delete(msg.id); }
    else stray.push(line);
  }
});
let stderr = "";
child.stderr.on("data", (d) => (stderr += d));
let id = 0;
function req(method, params, raw) {
  const myId = ++id;
  const t0 = Date.now();
  return new Promise((res) => {
    const timer = setTimeout(() => { waiters.delete(myId); res({ timeout: true, ms: Date.now() - t0 }); }, 20000);
    waiters.set(myId, (m) => { clearTimeout(timer); res({ ...m, ms: Date.now() - t0 }); });
    child.stdin.write((raw ?? JSON.stringify({ jsonrpc: "2.0", id: myId, method, params })) + "\n");
  });
}
const show = (label, r) => console.log(`\n### ${label} (${r.ms} ms)\n${JSON.stringify(r.timeout ? { timeout: true } : r.error ?? r.result, null, 1).slice(0, 1200)}`);

const init = await req("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "acceptance-probe", version: "0" } });
show("initialize", init);
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const list = await req("tools/list", {});
show("tools/list", list);
const tools = list.result?.tools ?? [];
console.log(`\ntools listed: ${tools.length}: ${tools.map((t) => t.name).join(", ")}`);
const argsFor = {
  get_context: { target: "billing.invoices" },
  impact: { target: "billing.invoices#C1" },
  why: { query: "billing#D1" },
  explain: { file: "src/web/checkout.ts" },
  drift: {},
  propose: { target: "billing#C1", why: "acceptance probe: dry check", dryRun: true },
  run_checks: { capsule: "users" },
};
for (const t of tools) {
  const r = await req("tools/call", { name: t.name, arguments: argsFor[t.name] ?? {} });
  show(`tools/call ${t.name} ${JSON.stringify(argsFor[t.name] ?? {})}`, r);
}
show("unknown tool", await req("tools/call", { name: "rm_rf", arguments: {} }));
show("bad arguments (explain without file)", await req("tools/call", { name: "explain", arguments: {} }));
show("path outside the project", await req("tools/call", { name: "explain", arguments: { file: "../../../../Windows/win.ini" } }));
show("unknown method", await req("does/not/exist", {}));
const junk = await req(null, null, "{this is not json");
console.log(`\n### malformed JSON line: ${junk.timeout ? "no reply within 20s" : JSON.stringify(junk)}`);
const after = await req("tools/list", {});
console.log(`\n### server still alive after malformed input: ${!after.timeout && Array.isArray(after.result?.tools)}`);
console.log(`\nnon-JSON-RPC lines on stdout (must be none): ${stray.length}${stray.length ? "\n" + stray.slice(0, 5).join("\n") : ""}`);
console.log(`stderr: ${stderr.trim().slice(0, 400) || "(empty)"}`);
child.kill();
process.exit(0);
