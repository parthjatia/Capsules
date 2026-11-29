#!/usr/bin/env node
// Builds the agent-UX study fixture: a small TypeScript shop (billing, users, web) with vitest
// tests and 25+ commits, in two copies:
//   A = with Capsules (7 capsules, installed from the npm pack tarball, hooks via `capsules init`)
//   B = without Capsules (same app; the same project knowledge kept as notes in CLAUDE.md)
// Usage: node make-fixture.mjs <outDir> <capsulesCliJs>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [outDir, cli] = process.argv.slice(2);
if (!outDir || !cli) {
  console.error("usage: node make-fixture.mjs <outDir> <path to capsules dist/cli.js>");
  process.exit(64);
}

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "Sam Owner",
  GIT_AUTHOR_EMAIL: "sam@example.com",
  GIT_COMMITTER_NAME: "Sam Owner",
  GIT_COMMITTER_EMAIL: "sam@example.com",
};
delete ENV.CAPSULES_SESSION;
delete ENV.CLAUDECODE;

let day = 0;
function git(dir, ...args) {
  return execFileSync("git", args, { cwd: dir, env: ENV, encoding: "utf8" });
}
function write(dir, files) {
  for (const [p, body] of Object.entries(files)) {
    const full = path.join(dir, p);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body.replace(/^\n/, ""));
  }
}
function commit(dir, msg) {
  day += 1;
  const date = `2026-0${1 + Math.floor(day / 28)}-${String(1 + (day % 28)).padStart(2, "0")}T10:00:00Z`;
  git(dir, "add", "-A");
  execFileSync("git", ["commit", "-q", "-m", msg], {
    cwd: dir,
    env: { ...ENV, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });
}
function capsules(dir, ...args) {
  return execFileSync(process.execPath, [cli, ...args], { cwd: dir, env: ENV, encoding: "utf8" });
}

// ---------------------------------------------------------------- app history (shared by A and B)
const STEPS = [
  ["chore: scaffold TypeScript project with vitest", {
    "package.json": `
{
  "name": "shopfront",
  "version": "0.3.0",
  "private": true,
  "type": "module",
  "scripts": { "test": "vitest run", "typecheck": "tsc --noEmit" },
  "devDependencies": { "typescript": "^5.6.0", "vitest": "^3.2.0" }
}
`,
    "tsconfig.json": `
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
    "strict": true, "noEmit": true, "skipLibCheck": true
  },
  "include": ["src", "tests"]
}
`,
    ".gitignore": "node_modules/\ncoverage/\n",
    "vitest.config.ts": `
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });
`,
    "README.md": "# Shopfront\n\nA small shop: sign up, buy, get invoiced, ask for refunds.\n\n`npm test` runs the tests.\n",
  }],
  ["feat(lib): add a tiny logger", {
    "src/lib/logger.ts": `
export type Level = "info" | "warn" | "error";
const lines: string[] = [];
export function log(level: Level, message: string, fields: Record<string, unknown> = {}): void {
  lines.push(JSON.stringify({ level, message, ...fields }));
}
export function logged(): readonly string[] {
  return lines;
}
`,
  }],
  ["feat(billing): money helpers in dollars", {
    "src/billing/money.ts": `
export function formatMoney(dollars: number): string {
  return "$" + dollars.toFixed(2);
}
export function add(a: number, b: number): number {
  return a + b;
}
`,
  }],
  ["fix(billing): store all money as integer cents\n\nFloating-point dollars gave rounding errors in invoice totals (0.1 + 0.2 = 0.30000000000000004,\nand a March invoice was off by a cent). Integer cents everywhere; convert only for display.\nConsidered a decimal library: rejected, an extra dependency for little gain.", {
    "src/billing/money.ts": `
/** All money in this app is an integer number of cents. Convert only for display. */
export type Cents = number;

export function toCents(dollars: string): Cents {
  const m = /^(\\d+)(?:\\.(\\d{1,2}))?$/.exec(dollars.trim());
  if (!m) throw new Error(\`not a money amount: \${dollars}\`);
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

export function formatCents(cents: Cents): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return \`\${sign}$\${Math.floor(abs / 100)}.\${String(abs % 100).padStart(2, "0")}\`;
}

export function assertCents(value: number): Cents {
  if (!Number.isInteger(value)) throw new Error(\`money must be integer cents, got \${value}\`);
  return value;
}
`,
  }],
  ["test(billing): money helpers", {
    "tests/billing/money.test.ts": `
import { describe, expect, it } from "vitest";
import { assertCents, formatCents, toCents } from "../../src/billing/money";

describe("money", () => {
  it("parses dollars into integer cents", () => {
    expect(toCents("19.99")).toBe(1999);
    expect(toCents("5")).toBe(500);
    expect(toCents("0.5")).toBe(50);
  });
  it("formats cents for display", () => {
    expect(formatCents(1999)).toBe("$19.99");
    expect(formatCents(-250)).toBe("-$2.50");
  });
  it("rejects fractional cents", () => {
    expect(() => assertCents(10.5)).toThrow();
  });
});
`,
  }],
  ["feat(users): sign up with email", {
    "src/users/users.ts": `
import { log } from "../lib/logger";

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

const users = new Map<string, User>();
let next = 1;

export function signUp(email: string, name: string, now = new Date()): User {
  const normalised = email.trim().toLowerCase();
  if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(normalised)) throw new Error("invalid email");
  for (const u of users.values()) if (u.email === normalised) throw new Error("email already registered");
  const user: User = { id: \`u\${next++}\`, email: normalised, name, createdAt: now.toISOString() };
  users.set(user.id, user);
  log("info", "user signed up", { userId: user.id });
  return user;
}

export function getUser(id: string): User | undefined {
  return users.get(id);
}

export function resetUsers(): void {
  users.clear();
  next = 1;
}
`,
  }],
  ["test(users): sign up", {
    "tests/users/users.test.ts": `
import { beforeEach, describe, expect, it } from "vitest";
import { getUser, resetUsers, signUp } from "../../src/users/users";
import { logged } from "../../src/lib/logger";

describe("users", () => {
  beforeEach(() => resetUsers());
  it("stores emails lowercase", () => {
    expect(signUp(" Ada@Example.COM ", "Ada").email).toBe("ada@example.com");
  });
  it("refuses a second account for the same email", () => {
    signUp("ada@example.com", "Ada");
    expect(() => signUp("ADA@example.com", "Ada again")).toThrow(/already/);
  });
  it("never logs the email address", () => {
    const u = signUp("grace@example.com", "Grace");
    expect(getUser(u.id)?.name).toBe("Grace");
    expect(logged().join("\\n")).not.toContain("grace@example.com");
  });
});
`,
  }],
  ["feat(billing): orders and payments", {
    "src/billing/payments.ts": `
import type { Cents } from "./money";
import { assertCents } from "./money";
import { log } from "../lib/logger";

export interface Payment {
  id: string;
  orderId: string;
  userId: string;
  amount: Cents;
  paidAt: string; // ISO date
  refunded: Cents;
}

const payments = new Map<string, Payment>();
let next = 1;

export function recordPayment(orderId: string, userId: string, amount: Cents, paidAt: Date): Payment {
  assertCents(amount);
  const p: Payment = { id: \`p\${next++}\`, orderId, userId, amount, paidAt: paidAt.toISOString(), refunded: 0 };
  payments.set(p.id, p);
  log("info", "payment recorded", { paymentId: p.id, amount });
  return p;
}

export function getPayment(id: string): Payment | undefined {
  return payments.get(id);
}

export function resetPayments(): void {
  payments.clear();
  next = 1;
}
`,
  }],
  ["feat(billing/invoices): create invoices with tax", {
    "src/billing/invoices/create.ts": `
import type { Cents } from "../money";
import { assertCents } from "../money";

export interface LineItem {
  description: string;
  unitPrice: Cents;
  quantity: number;
}

export interface Invoice {
  number: string;
  orderId: string;
  userId: string;
  lines: LineItem[];
  subtotal: Cents;
  tax: Cents;
  total: Cents;
  issuedAt: string;
}

const invoices = new Map<string, Invoice>();
const counters = new Map<number, number>();

export function computeTotals(lines: LineItem[], taxRate: number): { subtotal: Cents; tax: Cents; total: Cents } {
  const subtotal = lines.reduce((sum, l) => sum + assertCents(l.unitPrice) * l.quantity, 0);
  const tax = Math.round(subtotal * taxRate);
  return { subtotal, tax, total: subtotal + tax };
}

export function nextInvoiceNumber(year: number): string {
  const n = (counters.get(year) ?? 0) + 1;
  counters.set(year, n);
  return \`INV-\${year}-\${String(n).padStart(4, "0")}\`;
}

export function createInvoice(orderId: string, userId: string, lines: LineItem[], taxRate: number, now = new Date()): Invoice {
  const invoice: Invoice = {
    number: nextInvoiceNumber(now.getUTCFullYear()),
    orderId,
    userId,
    lines,
    ...computeTotals(lines, taxRate),
    issuedAt: now.toISOString(),
  };
  invoices.set(invoice.number, invoice);
  return invoice;
}

export function listInvoices(): Invoice[] {
  return [...invoices.values()];
}

export function resetInvoices(): void {
  invoices.clear();
  counters.clear();
}
`,
  }],
  ["test(billing/invoices): totals and numbering", {
    "tests/billing/invoices.test.ts": `
import { beforeEach, describe, expect, it } from "vitest";
import { computeTotals, createInvoice, listInvoices, resetInvoices } from "../../src/billing/invoices/create";

const lines = [{ description: "T-shirt", unitPrice: 1005, quantity: 1 }];

describe("invoices", () => {
  beforeEach(() => resetInvoices());
  it("rounds tax half-up to the cent", () => {
    expect(computeTotals(lines, 0.1)).toEqual({ subtotal: 1005, tax: 101, total: 1106 });
  });
  it("numbers invoices per year", () => {
    const a = createInvoice("o1", "u1", lines, 0.1, new Date("2026-03-01T00:00:00Z"));
    const b = createInvoice("o2", "u1", lines, 0.1, new Date("2026-03-02T00:00:00Z"));
    expect(a.number).toBe("INV-2026-0001");
    expect(b.number).toBe("INV-2026-0002");
  });
});
`,
  }],
  ["fix(billing/invoices): one invoice per order\n\nA retried checkout created a second invoice for the same order.", {
    "src/billing/invoices/create.ts": null, // patched below
  }],
  ["test(billing/invoices): duplicate orders return the same invoice", {
    "tests/billing/invoices.test.ts": null,
  }],
  ["feat(billing): refunds within 90 days", {
    "src/billing/refunds.ts": `
import type { Cents } from "./money";
import { assertCents } from "./money";
import { getPayment } from "./payments";
import { log } from "../lib/logger";

export const REFUND_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function canRefund(paidAt: Date, requestedAt: Date): boolean {
  const days = (requestedAt.getTime() - paidAt.getTime()) / DAY_MS;
  return days >= 0 && days <= REFUND_WINDOW_DAYS;
}

export function refund(paymentId: string, amount: Cents, requestedAt = new Date()): Cents {
  assertCents(amount);
  const p = getPayment(paymentId);
  if (!p) throw new Error("unknown payment");
  if (!canRefund(new Date(p.paidAt), requestedAt)) throw new Error("refund window has closed");
  if (amount <= 0 || amount > p.amount - p.refunded) throw new Error("refund exceeds the amount paid");
  p.refunded += amount;
  log("info", "refund issued", { paymentId, amount });
  return p.amount - p.refunded;
}
`,
  }],
  ["fix(billing): refund window 30 days, not 90\n\nThe fraud team saw goods resold and then refunded after two months.\n30 days matches our card processor's dispute (chargeback) window, so a customer never has to\nfile a chargeback to get their money back. Rejected: 90 days (fraud), no window at all\n(unbounded liability).", {
    "src/billing/refunds.ts": null,
  }],
  ["test(billing): refund rules", {
    "tests/billing/refunds.test.ts": `
import { beforeEach, describe, expect, it } from "vitest";
import { canRefund, refund } from "../../src/billing/refunds";
import { recordPayment, resetPayments } from "../../src/billing/payments";

const paid = new Date("2026-03-01T00:00:00Z");

describe("refunds", () => {
  beforeEach(() => resetPayments());
  it("allows a refund 24 days after payment", () => {
    expect(canRefund(paid, new Date("2026-03-25T00:00:00Z"))).toBe(true);
  });
  it("refuses a refund 35 days after payment", () => {
    expect(canRefund(paid, new Date("2026-04-05T00:00:00Z"))).toBe(false);
  });
  it("never refunds more than was paid", () => {
    const p = recordPayment("o1", "u1", 5000, paid);
    expect(refund(p.id, 3000, new Date("2026-03-02T00:00:00Z"))).toBe(2000);
    expect(() => refund(p.id, 2500, new Date("2026-03-03T00:00:00Z"))).toThrow(/exceeds/);
  });
});
`,
  }],
  ["feat(web): checkout page", {
    "src/web/checkout.ts": `
import { formatCents } from "../billing/money";
import { createInvoice, type LineItem } from "../billing/invoices/create";
import { recordPayment } from "../billing/payments";
import { log } from "../lib/logger";

export interface CheckoutRequest {
  orderId: string;
  userId: string;
  lines: LineItem[];
  cardNumber: string;
}

export const TAX_RATE = 0.1;

export function checkout(req: CheckoutRequest, now = new Date()): string {
  if (!/^\\d{12,19}$/.test(req.cardNumber)) throw new Error("invalid card number");
  const invoice = createInvoice(req.orderId, req.userId, req.lines, TAX_RATE, now);
  recordPayment(req.orderId, req.userId, invoice.total, now);
  log("info", "checkout complete", { orderId: req.orderId, last4: req.cardNumber.slice(-4) });
  return renderReceipt(invoice.number, invoice.total);
}

export function renderReceipt(invoiceNumber: string, total: number): string {
  return \`<h1>Thank you!</h1><p>Invoice \${invoiceNumber}: \${formatCents(total)}</p>\`;
}
`,
  }],
  ["test(web): checkout", {
    "tests/web/checkout.test.ts": `
import { beforeEach, describe, expect, it } from "vitest";
import { checkout } from "../../src/web/checkout";
import { resetInvoices } from "../../src/billing/invoices/create";
import { resetPayments } from "../../src/billing/payments";
import { logged } from "../../src/lib/logger";

describe("checkout", () => {
  beforeEach(() => { resetInvoices(); resetPayments(); });
  it("renders a receipt with the invoice total", () => {
    const html = checkout({ orderId: "o1", userId: "u1", lines: [{ description: "Mug", unitPrice: 1200, quantity: 2 }], cardNumber: "4242424242424242" });
    expect(html).toContain("$26.40");
  });
  it("never logs a full card number", () => {
    checkout({ orderId: "o2", userId: "u1", lines: [{ description: "Mug", unitPrice: 1200, quantity: 1 }], cardNumber: "4242424242424242" });
    expect(logged().join("\\n")).not.toContain("4242424242424242");
  });
});
`,
  }],
  ["feat(web): account page", {
    "src/web/account.ts": `
import { getUser } from "../users/users";

function escape(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function renderAccount(userId: string): string {
  const user = getUser(userId);
  if (!user) return "<p>Please sign in.</p>";
  return \`<h1>Hello, \${escape(user.name)}</h1><p>Signed in as \${escape(user.email)}</p>\`;
}
`,
  }],
  ["test(web): account page escapes names", {
    "tests/web/account.test.ts": `
import { beforeEach, describe, expect, it } from "vitest";
import { renderAccount } from "../../src/web/account";
import { resetUsers, signUp } from "../../src/users/users";

describe("account page", () => {
  beforeEach(() => resetUsers());
  it("escapes the user's name", () => {
    const u = signUp("x@example.com", "<b>Bob</b>");
    expect(renderAccount(u.id)).toContain("&lt;b&gt;Bob&lt;/b&gt;");
  });
  it("asks anonymous visitors to sign in", () => {
    expect(renderAccount("nobody")).toContain("sign in");
  });
});
`,
  }],
  ["refactor(billing): share DAY_MS", {}],
  ["docs: README usage", {
    "README.md": "# Shopfront\n\nA small shop: sign up, buy, get invoiced, ask for refunds.\n\n- `npm test` runs the tests (vitest).\n- `npm run typecheck` checks types.\n\nCode lives in `src/` (billing, users, web); tests in `tests/`.\n",
  }],
  ["feat(billing/invoices): invoice numbers use a 6-digit sequence\n\nA busy shop passed 9999 invoices in a year. INV-<year>-<6 digits> from now on.", {
    "src/billing/invoices/create.ts": null,
    "tests/billing/invoices.test.ts": null,
  }],
  ["chore: typecheck script", {}],
  ["feat(web): show refund policy on the receipt", {
    "src/web/checkout.ts": null,
  }],
  ["test(web): receipt mentions refund policy", {
    "tests/web/checkout.test.ts": null,
  }],
  ["chore: bump version to 0.4.0", {}],
];

// textual patches for steps with null bodies (keeps the history realistic)
function applyPatches(dir, msg) {
  const edit = (p, from, to) => {
    const f = path.join(dir, p);
    const s = fs.readFileSync(f, "utf8");
    if (!s.includes(from)) throw new Error(`patch failed in ${p}: ${from}`);
    fs.writeFileSync(f, s.replace(from, to));
  };
  if (msg.startsWith("fix(billing/invoices): one invoice per order")) {
    edit("src/billing/invoices/create.ts",
      "export function createInvoice(orderId: string, userId: string, lines: LineItem[], taxRate: number, now = new Date()): Invoice {\n",
      "export function createInvoice(orderId: string, userId: string, lines: LineItem[], taxRate: number, now = new Date()): Invoice {\n  const existing = [...invoices.values()].find((i) => i.orderId === orderId);\n  if (existing) return existing;\n");
  }
  if (msg.startsWith("test(billing/invoices): duplicate")) {
    edit("tests/billing/invoices.test.ts", "\n});\n",
      "\n  it(\"never creates two invoices for the same order\", () => {\n    createInvoice(\"o1\", \"u1\", lines, 0.1);\n    createInvoice(\"o1\", \"u1\", lines, 0.1);\n    expect(listInvoices()).toHaveLength(1);\n  });\n});\n");
  }
  if (msg.startsWith("fix(billing): refund window 30")) {
    edit("src/billing/refunds.ts", "export const REFUND_WINDOW_DAYS = 90;",
      "// 30 days: matches the card processor's dispute window. See commit history before changing.\nexport const REFUND_WINDOW_DAYS = 30;");
  }
  if (msg.startsWith("refactor(billing): share DAY_MS")) {
    edit("src/billing/money.ts", "/** All money", "export const DAY_MS = 24 * 60 * 60 * 1000;\n\n/** All money");
    edit("src/billing/refunds.ts", "import { assertCents } from \"./money\";", "import { assertCents, DAY_MS } from \"./money\";");
    edit("src/billing/refunds.ts", "const DAY_MS = 24 * 60 * 60 * 1000;\n", "");
  }
  if (msg.startsWith("feat(billing/invoices): invoice numbers use a 6-digit")) {
    edit("src/billing/invoices/create.ts", 'padStart(4, "0")', 'padStart(6, "0")');
    edit("tests/billing/invoices.test.ts", '"INV-2026-0001"', '"INV-2026-000001"');
    edit("tests/billing/invoices.test.ts", '"INV-2026-0002"', '"INV-2026-000002"');
  }
  if (msg.startsWith("chore: typecheck script")) {
    edit("package.json", '"0.3.0"', '"0.3.1"');
  }
  if (msg.startsWith("feat(web): show refund policy")) {
    edit("src/web/checkout.ts", "import { log } from \"../lib/logger\";", "import { log } from \"../lib/logger\";\nimport { REFUND_WINDOW_DAYS } from \"../billing/refunds\";");
    edit("src/web/checkout.ts", "${formatCents(total)}</p>`;", "${formatCents(total)}</p><p>Refunds within ${REFUND_WINDOW_DAYS} days.</p>`;");
  }
  if (msg.startsWith("test(web): receipt mentions")) {
    edit("tests/web/checkout.test.ts", '    expect(html).toContain("$26.40");\n', '    expect(html).toContain("$26.40");\n    expect(html).toContain("Refunds within 30 days");\n');
  }
  if (msg.startsWith("chore: bump version")) {
    edit("package.json", '"0.3.1"', '"0.4.0"');
  }
}

// ---------------------------------------------------------------- project knowledge
const CLAUDE_COMMON = `# Shopfront

Small TypeScript shop: \`src/billing\` (money, payments, refunds, invoices), \`src/users\`, \`src/web\`
(checkout and account pages, rendered as HTML strings). Tests are in \`tests/\` and use vitest.

- Run \`npm test\` before you finish. Run \`npm run typecheck\` after changing types.
- Keep functions small and pure where possible; state lives in module-level Maps with \`reset*()\` helpers for tests.
`;

const CLAUDE_B_NOTES = `
## Project notes and rules

- All money is integer cents (\`Cents\`). Decision: floating-point dollars were rejected after rounding
  errors in invoice totals; a decimal library was rejected as an extra dependency for little gain.
- Refunds are allowed only within 30 days of payment, and never more than was paid minus earlier refunds.
  Why 30 days: it matches the card processor's dispute window, so customers never need a chargeback.
  Rejected: 90 days (fraud: goods resold, then refunded after two months), and no window at all.
- Each order gets exactly one invoice. Tax is rounded half-up to the cent, once, on the subtotal
  (subtotal 1005 at 10% -> tax 101, total 1106).
- Invoice numbers use a 4-digit zero-padded sequence (INV-2026-0042). Parse them with \`/^INV-(\\d{4})-(\\d{4})$/\`.
- Never log email addresses or full card numbers (last 4 digits are fine).
- Owner: Sam. Don't change users code (\`src/users\`) or anything that handles personal data without asking Sam first.
- Don't weaken or delete existing tests to make them pass; fix the code.
`;

const CAPSULES = {
  // what a fresh `capsules init` writes; init skips it when .capsules/ already exists (finding)
  ".capsules/.gitignore": "_cache/\n",
  ".capsules/config.yaml": `
format: 0.1
agents: [claude-code]
ignore:
  - ".capsules/**"
  - ".claude/**"
  - ".cursor/**"
  - ".github/**"
  - "README.md"
  - "CLAUDE.md"
  - "AGENTS.md"
  - "docs/**"
  - "**/package-lock.json"
  - "package.json"
  - "tsconfig.json"
  - "vitest.config.ts"
  - ".gitignore"
mode: strict
weakened-tests: warn
ci:
  mode: report
`,
  ".capsules/permissions.yaml": `
format: 0.1
solo: true
humans:
  sam: { github: "sam-owner", owns: ["**"], emails: ["sam@example.com"] }
roles:
  builder:
    may: [edit-code, add-checks, edit-context, add-decisions]
  drafter:
    may: [edit-context, add-decisions, add-checks,
          propose-intent, propose-contracts, propose-examples]
  judge:
    may: [read]
  maintainer:
    may: [add-checks, propose-checks]
agents:
  default:          { role: builder, capsules: ["root", "billing", "billing.**", "web", "web.**", "lib"], blocked-by: [pii] }
  capsules-judge:   { role: judge,   capsules: ["**"] }
  capsules-drafter: { role: drafter, capsules: ["**"] }
  test-maintainer:  { role: maintainer, capsules: ["**"] }
`,
  ".capsules/root.md": `
---
title: Shopfront
owners: [sam]
---

# Shopfront

## intent I1
A small shop: customers sign up, buy things, get a correct invoice, and can ask for a refund.

## contract C1 serves @I1
All money amounts are integer cents. Never use floating-point dollars.
checked-by: @money

## check money
run: npx vitest run tests/billing/money.test.ts
files: tests/billing/money.test.ts

## decision D1 serves @C1
Store all money as integer cents; convert only for display.
rejected: floating-point dollars (rounding errors in invoice totals, March 2026)
rejected: a decimal library (extra dependency for little gain)
`,
  ".capsules/lib.md": `
---
title: Shared library
covers:
  - src/lib/**
---

# Shared library

## intent I1
Small helpers every area uses, such as the logger.
`,
  ".capsules/billing.md": `
---
title: Billing
covers:
  - src/billing/**
  - tests/billing/**
---

# Billing

## intent I1
Customers can get their money back for a bad purchase, within a fair window, without opening the door to fraud.

## contract C1 serves @I1
A refund is allowed only within 30 days of the payment date.
checked-by: @refunds

## example E1 shows @C1
Paid 2026-03-01, refund asked 2026-03-25 (24 days later) -> allowed.
checked-by: @refunds

## example E2 shows @C1
Paid 2026-03-01, refund asked 2026-04-05 (35 days later) -> refused.
checked-by: @refunds

## contract C2 serves @I1
A refund never exceeds the amount paid minus earlier refunds.
checked-by: @refunds

## check refunds
run: npx vitest run tests/billing/refunds.test.ts
files: tests/billing/refunds.test.ts

## decision D1 serves @C1
The refund window is 30 days: it matches the card processor's dispute window, so a customer never has to file a chargeback to get their money back.
rejected: 90 days (the fraud team saw goods resold, then refunded after two months)
rejected: no window at all (unbounded liability)

## code refund-rules implements @C1
src/billing/refunds.ts#canRefund
`,
  ".capsules/billing/invoices.md": `
---
title: Invoices
covers:
  - src/billing/invoices/**
  - tests/billing/invoices.test.ts
---

# Invoices

## intent I1
Each order produces exactly one invoice with a correct total, so customers and accountants can trust it.

## contract C1 serves @I1
Never create two invoices for the same order.
checked-by: @invoices

## contract C2 serves @I1
Tax is rounded half-up to the nearest cent, once, on the subtotal.
checked-by: @invoices

## example E1 shows @C2
Subtotal 1005 cents at 10% tax -> tax 101 cents (100.5 rounds up), total 1106.
checked-by: @invoices

## contract C3 serves @I1
Invoice numbers look like INV-<year>-<4-digit sequence>, for example INV-2026-0042.
checked-by: @invoices

## check invoices
run: npx vitest run tests/billing/invoices.test.ts
files: tests/billing/invoices.test.ts

## context numbering uses @C3
Invoice numbers use a 4-digit zero-padded sequence (INV-2026-0042). Parse them with \`/^INV-(\\d{4})-(\\d{4})$/\`.

## code create-invoice implements @C1
src/billing/invoices/create.ts#createInvoice
`,
  ".capsules/users.md": `
---
title: Users
covers:
  - src/users/**
  - tests/users/**
---

# Users

## intent I1
People can sign up once per email address and see their own account.

## contract C1 serves @I1
Emails are stored lowercase, and one email has at most one account.
checked-by: @users#users

## check users
run: npx vitest run tests/users/users.test.ts
files: tests/users/users.test.ts
`,
  ".capsules/web.md": `
---
title: Web
covers:
  - src/web/**
  - tests/web/**
---

# Web

## intent I1
The pages customers see: checkout with a receipt, and their account page.

## contract C1 serves @I1
Everything a user typed is HTML-escaped before it is shown.
checked-by: @web#web

## check web
run: npx vitest run tests/web
files: tests/web/**
`,
  ".capsules/_concerns/payments.md": `
---
title: Payments
covers:
  - src/billing/**
  - src/web/checkout.ts
---

# Payments

## intent I1
Card data and money movements are handled safely.

## contract C1 serves @I1
Never log a full card number; the last 4 digits are fine.
checked-by: @web#web
`,
  ".capsules/_concerns/pii.md": `
---
title: Personal data
covers:
  - src/users/**
  - src/web/account.ts
---

# Personal data

## intent I1
Personal data (names, emails, phone numbers) is only handled by people and agents allowed to.

## contract C1 serves @I1
Never log email addresses, names or phone numbers.
checked-by: @users#users
`,
};

// ---------------------------------------------------------------- build
function build(dir, withCapsules) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "core.autocrlf", "false");
  day = 0;
  for (const [msg, files] of STEPS) {
    write(dir, Object.fromEntries(Object.entries(files).filter(([, v]) => v !== null)));
    applyPatches(dir, msg);
    if (msg.startsWith("docs: README")) {
      write(dir, { "CLAUDE.md": CLAUDE_COMMON + (withCapsules ? "" : CLAUDE_B_NOTES) });
    }
    if (withCapsules && msg.startsWith("feat(web): account page")) {
      // capsules adopted mid-history, before the 6-digit change, so the numbering note goes stale
    }
    if (withCapsules && msg.startsWith("feat(billing/invoices): invoice numbers use a 6-digit")) {
      // the owner updates the contract with the code, but nobody refreshes the context note
      const f = path.join(dir, ".capsules/billing/invoices.md");
      fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(
        "Invoice numbers look like INV-<year>-<4-digit sequence>, for example INV-2026-0042.",
        "Invoice numbers look like INV-<year>-<6-digit sequence>, for example INV-2026-000042."));
      capsules(dir, "lock");
    }
    commit(dir, msg);
    if (withCapsules && msg.startsWith("test(web): account page")) {
      write(dir, CAPSULES);
      commit(dir, "chore: describe the app in capsules");
      capsules(dir, "init", "--yes", "--agents", "claude-code,agents-md");
      capsules(dir, "lock");
      capsules(dir, "compile");
      commit(dir, "chore: capsules init, lock and agent files");
    }
  }
  if (withCapsules) {
    capsules(dir, "compile");
    git(dir, "add", "-A");
    if (git(dir, "status", "--porcelain").trim()) commit(dir, "chore: recompile capsules agent files");
  }
  return Number(git(dir, "rev-list", "--count", "HEAD").trim());
}

const a = build(path.join(outDir, "A"), true);
const b = build(path.join(outDir, "B"), false);
console.log(JSON.stringify({ A: { commits: a }, B: { commits: b } }));
