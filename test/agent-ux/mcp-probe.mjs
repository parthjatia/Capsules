#!/usr/bin/env node
// Part 1: call each Capsules MCP tool with realistic and bad inputs over stdio JSON-RPC, as an
// MCP client would, and record response size, error flag and a preview.
// Usage: node mcp-probe.mjs <projectDir> <capsulesCliJs> > mcp.json
import { spawn } from "node:child_process";

const [dir, cli] = process.argv.slice(2);
const ENV = { ...process.env };
for (const k of Object.keys(ENV)) if (k.startsWith("CLAUDE") || k === "CAPSULES_SESSION") delete ENV[k];

const calls = [
  ["get_context", { target: "billing.invoices" }],
  ["get_context", { target: "src/billing/refunds.ts", budget: 500 }],
  ["get_context", { target: "nope.capsule" }],
  ["get_context", {}],
  ["impact", { address: "billing#C1" }],
  ["impact", { address: "billing#C99" }],
  ["impact", { address: "payments-service:billing#C1" }],
  ["why", { topic: "billing#C1" }],
  ["why", { topic: "refund window" }],
  ["why", { topic: "floating point dollars" }],
  ["why", { topic: "" }],
  ["explain", { file: "src/web/checkout.ts" }],
  ["explain", { file: "src\\billing\\refunds.ts" }],
  ["explain", { file: "src/does/not/exist.ts" }],
  ["drift", {}],
  ["drift", { target: "billing.invoices" }],
  ["propose", { address: "billing#C1", why: "Product asked for a 14-day refund window", text: "A refund is allowed only within 14 days of the payment date." }],
  ["propose", { address: "billing#C1", why: "Go back to 90 days, customers complain" }],
  ["propose", { address: "billing#C42", why: "x" }],
  ["propose", { address: "billing#C1" }],
  ["run_checks", { target: "billing" }],
  ["run_checks", { target: "nonexistent" }],
  ["not_a_tool", {}],
];

const child = spawn(process.execPath, [cli, "mcp"], { cwd: dir, env: ENV, stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const pending = new Map();
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    pending.get(msg.id)?.(msg);
  }
});
let id = 0;
const send = (method, params) =>
  new Promise((resolve) => {
    const myId = ++id;
    const t0 = Date.now();
    pending.set(myId, (m) => resolve({ ...m, ms: Date.now() - t0 }));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: myId, method, params }) + "\n");
  });

const init = await send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe", version: "0" } });
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const out = { initialize: init.result, calls: [] };
for (const [name, args] of calls) {
  const r = await send("tools/call", { name, arguments: args });
  const text = r.result?.content?.map((c) => c.text).join("\n") ?? "";
  out.calls.push({
    tool: name, args, ms: r.ms,
    rpcError: r.error ?? null,
    isError: r.result?.isError ?? false,
    chars: text.length, tokens: Math.round(text.length / 4),
    preview: text.slice(0, 600),
  });
}
child.stdin.end();
child.kill();
console.log(JSON.stringify(out, null, 2));
process.exit(0);
