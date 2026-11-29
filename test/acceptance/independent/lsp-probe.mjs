#!/usr/bin/env node
// Phase 4: drive `capsules lsp` with LSP base-protocol framing (Content-Length headers).
// Opens .capsules/billing/invoices.md, hovers over an `@C1` reference and asks for its
// definition, then sends a broken capsule via didChange and waits for diagnostics.
// Usage (cwd = fixture project): node lsp-probe.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const file = path.join(root, ".capsules", "billing", "invoices.md");
const uri = pathToFileURL(file).href;
const text = fs.readFileSync(file, "utf8");
const lines = text.split("\n");
const refLine = lines.findIndex((l) => l.startsWith("## example E1 shows @C1"));
const refChar = lines[refLine].indexOf("@C1") + 1;

const child = spawn("capsules", ["lsp"], { shell: true, stdio: ["pipe", "pipe", "pipe"] });
let buf = Buffer.alloc(0);
const got = [];
child.stdout.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const h = buf.indexOf("\r\n\r\n");
    if (h < 0) return;
    const m = /Content-Length: (\d+)/i.exec(buf.slice(0, h).toString());
    if (!m) { got.push({ bad: buf.slice(0, h).toString() }); buf = buf.slice(h + 4); continue; }
    const n = Number(m[1]);
    if (buf.length < h + 4 + n) return;
    got.push(JSON.parse(buf.slice(h + 4, h + 4 + n).toString()));
    buf = buf.slice(h + 4 + n);
  }
});
const send = (o) => {
  const s = JSON.stringify({ jsonrpc: "2.0", ...o });
  child.stdin.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reply = (id) => got.find((m) => m.id === id);

send({ id: 1, method: "initialize", params: { processId: null, rootUri: pathToFileURL(root).href, capabilities: {} } });
await wait(3000);
send({ method: "initialized", params: {} });
send({ method: "textDocument/didOpen", params: { textDocument: { uri, languageId: "markdown", version: 1, text } } });
await wait(2000);
send({ id: 2, method: "textDocument/hover", params: { textDocument: { uri }, position: { line: refLine, character: refChar } } });
send({ id: 3, method: "textDocument/definition", params: { textDocument: { uri }, position: { line: refLine, character: refChar } } });
send({ id: 4, method: "textDocument/completion", params: { textDocument: { uri }, position: { line: refLine, character: refChar } } });
const broken = text.replace("## example E1 shows @C1", "## example E1 shows @C99");
send({ method: "textDocument/didChange", params: { textDocument: { uri, version: 2 }, contentChanges: [{ text: broken }] } });
await wait(3000);
send({ id: 5, method: "shutdown" });
await wait(1000);
send({ method: "exit" });
await wait(500);

const out = (label, v) => console.log(`\n### ${label}\n${JSON.stringify(v, null, 1).slice(0, 900)}`);
out("initialize -> capabilities", reply(1)?.result?.capabilities ?? reply(1));
out(`hover at line ${refLine + 1}, char ${refChar} (@C1)`, reply(2)?.result ?? reply(2));
out("definition", reply(3)?.result ?? reply(3));
out("completion (first 3)", (reply(4)?.result?.items ?? reply(4)?.result ?? []).slice?.(0, 3));
out("diagnostics notifications", got.filter((m) => m.method === "textDocument/publishDiagnostics").map((m) => m.params.diagnostics.map((d) => `${d.code ?? ""} ${d.message}`.slice(0, 160))));
out("shutdown", reply(5) ?? "(no reply)");
console.log(`\nframes received: ${got.length}; malformed frames: ${got.filter((m) => m.bad).length}`);
child.kill();
