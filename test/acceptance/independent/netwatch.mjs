// Preload (node --import) that records every outbound socket or DNS lookup made by a Node
// process, to prove capsules makes no network requests. Log path: $NETWATCH_LOG.
import net from "node:net"; import dns from "node:dns"; import fs from "node:fs";
const log = (what) => fs.appendFileSync(process.env.NETWATCH_LOG, `${process.pid} ${process.argv.slice(1, 3).join(" ")} ${what}\n`);
const oc = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { const o = a[0]; if (!(o && typeof o === "object" && o.path)) log(`connect ${JSON.stringify(o).slice(0, 120)}`); return oc.apply(this, a); };
const ol = dns.lookup; dns.lookup = function (h, ...r) { log(`dns ${h}`); return ol.call(this, h, ...r); };
if (globalThis.fetch) { const of = globalThis.fetch; globalThis.fetch = (...a) => { log(`fetch ${String(a[0]).slice(0, 120)}`); return of(...a); }; }
