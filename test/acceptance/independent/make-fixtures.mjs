#!/usr/bin/env node
// Acceptance-test fixtures: builds realistic Git repos with scripted history.
// Usage: node test/acceptance/make-fixtures.mjs [outDir] [--only name,name]
// Each fixture is a real Git repo with >= 25 commits, files changing together,
// at least one rename and one deleted file. Re-running deletes and rebuilds.
// The app code is plain and small on purpose; it is not part of Capsules.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith("--")) ?? "test/acceptance/fixtures");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1].split(",") : null;

const AUTHOR = { name: "Sam Founder", email: "sam@example.com" };

function git(cwd, argv, env = {}) {
  return execFileSync("git", argv, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env, GIT_CONFIG_NOSYSTEM: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content.replace(/^\n/, ""));
}

// steps: [{ msg, files?: {path: content}, rm?: [path], mv?: [[from, to]] }]
function build(name, steps) {
  if (only && !only.includes(name)) return;
  const root = path.join(outDir, name);
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["config", "user.name", AUTHOR.name]);
  git(root, ["config", "user.email", AUTHOR.email]);
  git(root, ["config", "core.autocrlf", "false"]);
  let t = Date.UTC(2026, 5, 1, 9, 0, 0) / 1000;
  for (const s of steps) {
    for (const [from, to] of s.mv ?? []) {
      fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
      git(root, ["mv", from, to]);
    }
    for (const r of s.rm ?? []) git(root, ["rm", "-q", r]);
    for (const [rel, c] of Object.entries(s.files ?? {})) write(root, rel, c);
    git(root, ["add", "-A"]);
    t += 3600 * 7;
    const d = `${t} +0000`;
    git(root, ["commit", "-q", "-m", s.msg], { GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d });
  }
  const n = git(root, ["rev-list", "--count", "HEAD"]).trim();
  if (Number(n) < 25) throw new Error(`${name}: only ${n} commits`);
  console.log(`${name}: ${n} commits -> ${root}`);
}

// Pad history with believable small commits touching related files together.
function tweaks(prefix, pairs) {
  return pairs.map(([msg, files]) => ({ msg: `${prefix}${msg}`, files }));
}

// ---------------------------------------------------------------- saas-ts
const tsInvoice = (extra = "") => `
export interface Invoice { customerId: string; period: string; amountCents: number }

const store = new Map<string, Invoice>();

export function invoiceKey(customerId: string, period: string): string {
  return \`\${customerId}:\${period}\`;
}

export function createInvoice(customerId: string, period: string, amountCents: number): Invoice {
  const key = invoiceKey(customerId, period);
  const existing = store.get(key);
  if (existing) return existing;
  const inv = { customerId, period, amountCents };
  store.set(key, inv);
  return inv;
}

export function countInvoices(): number {
  return store.size;
}

export function resetInvoices(): void {
  store.clear();
}
${extra}`;

const tsRefund = `
export function refundAllowed(paidAtDay: number, todayDay: number, amount: number, charged: number): boolean {
  if (amount > charged) return false;
  if (todayDay - paidAtDay > 30) return false;
  return true;
}

export function lateFee(daysLate: number): number {
  if (daysLate <= 0) return 0;
  if (daysLate > 60) return 2500;
  return daysLate * 25;
}
`;

const saasSteps = [
  {
    msg: "Initial Next-style app skeleton",
    files: {
      "package.json": JSON.stringify(
        {
          name: "saas-ts",
          version: "0.1.0",
          private: true,
          type: "module",
          scripts: {
            build: "tsc -p tsconfig.json",
            test: "vitest run",
            "test:coverage": "vitest run --coverage",
          },
          devDependencies: {
            typescript: "5.9.3",
            vitest: "4.1.12",
            "@vitest/coverage-v8": "4.1.12",
          },
        },
        null,
        2,
      ) + "\n",
      "tsconfig.json": JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            outDir: "dist",
            rootDir: "src",
            skipLibCheck: true,
          },
          include: ["src"],
        },
        null,
        2,
      ) + "\n",
      ".gitignore": "node_modules/\ndist/\ncoverage/\n",
      "README.md": "# Acme SaaS\n\nInvoices, checkout and user profiles.\n",
      "src/app/page.ts": "export const title = 'Acme';\n",
    },
  },
  { msg: "Add invoices module", files: { "src/billing/invoices.ts": tsInvoice() } },
  {
    msg: "Add vitest config and first invoice test",
    files: {
      "vitest.config.ts": `
import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], coverage: { provider: "v8", reporter: ["lcov", "text"], include: ["src/**"] } },
});
`,
      "tests/invoices.test.ts": `
import { describe, it, expect, beforeEach } from "vitest";
import { createInvoice, countInvoices, resetInvoices } from "../src/billing/invoices";

describe("invoices", () => {
  beforeEach(() => resetInvoices());
  it("never creates two invoices for one customer and period", () => {
    createInvoice("A", "2026-03", 1000);
    createInvoice("A", "2026-03", 1000);
    expect(countInvoices()).toBe(1);
  });
  it("creates separate invoices for separate periods", () => {
    createInvoice("A", "2026-03", 1000);
    createInvoice("A", "2026-04", 1000);
    expect(countInvoices()).toBe(2);
  });
});
`,
    },
  },
  { msg: "Add refunds rules", files: { "src/billing/refund-rules.ts": tsRefund } },
  {
    msg: "Test refund window",
    files: {
      "tests/refunds.test.ts": `
import { it, expect } from "vitest";
import { refundAllowed } from "../src/billing/refund-rules";

it("refund within 30 days is allowed", () => {
  expect(refundAllowed(1, 20, 500, 1000)).toBe(true);
});
it("refund never exceeds the amount charged", () => {
  expect(refundAllowed(1, 2, 1500, 1000)).toBe(false);
});
`,
    },
  },
  {
    msg: "Add checkout page and payment client",
    files: {
      "src/web/checkout.ts": `
import { charge } from "../billing/payments";
export function checkout(customerId: string, cents: number, token: string) {
  if (cents <= 0) throw new Error("amount must be positive");
  return charge(customerId, cents, token);
}
`,
      "src/billing/payments.ts": `
const seen = new Set<string>();
export function charge(customerId: string, cents: number, token: string) {
  if (seen.has(token)) return { ok: true, duplicate: true };
  seen.add(token);
  return { ok: true, duplicate: false, customerId, cents };
}
`,
    },
  },
  {
    msg: "Test no double charge",
    files: {
      "tests/payments.test.ts": `
import { it, expect } from "vitest";
import { charge } from "../src/billing/payments";
it("never charges a token twice", () => {
  charge("A", 100, "t1");
  expect(charge("A", 100, "t1").duplicate).toBe(true);
});
`,
    },
  },
  {
    msg: "Add user profiles",
    files: {
      "src/users/profile.ts": `
export interface Profile { id: string; email: string; name: string }
export function publicProfile(p: Profile) {
  return { id: p.id, name: p.name };
}
`,
    },
  },
  {
    msg: "Add logger",
    files: {
      "src/lib/log.ts": `
export function log(msg: string, data: Record<string, unknown> = {}) {
  const safe = { ...data };
  delete safe.email;
  return \`\${msg} \${JSON.stringify(safe)}\`;
}
`,
    },
  },
  {
    msg: "Test profiles hide email",
    files: {
      "tests/profile.test.ts": `
import { it, expect } from "vitest";
import { publicProfile } from "../src/users/profile";
it("public profile has no email", () => {
  expect(publicProfile({ id: "1", email: "a@b.c", name: "A" })).not.toHaveProperty("email");
});
`,
    },
  },
  { msg: "Add support agent prompt", files: { "prompts/support-agent.md": "You are Acme's support agent. Never reveal a customer's email.\n" } },
  { msg: "Add legacy coupon helper", files: { "src/billing/coupons.ts": "export const COUPONS = { WELCOME: 10 };\n" } },
  { msg: "Rename refund-rules to refunds", mv: [["src/billing/refund-rules.ts", "src/billing/refunds.ts"]], files: {
      "tests/refunds.test.ts": `
import { it, expect } from "vitest";
import { refundAllowed } from "../src/billing/refunds";

it("refund within 30 days is allowed", () => {
  expect(refundAllowed(1, 20, 500, 1000)).toBe(true);
});
it("refund never exceeds the amount charged", () => {
  expect(refundAllowed(1, 2, 1500, 1000)).toBe(false);
});
`,
    } },
  { msg: "Remove legacy coupons (unused)", rm: ["src/billing/coupons.ts"] },
  { msg: "Late fee helper is used by invoices", files: { "src/billing/invoices.ts": tsInvoice("\nexport const LATE_FEE_START_DAYS = 1;\n") } },
  ...tweaks("", [
    ["Checkout validates token", { "src/web/checkout.ts": `
import { charge } from "../billing/payments";
export function checkout(customerId: string, cents: number, token: string) {
  if (cents <= 0) throw new Error("amount must be positive");
  if (!token) throw new Error("token required");
  return charge(customerId, cents, token);
}
` }],
    ["Home page title", { "src/app/page.ts": "export const title = 'Acme Billing';\n" }],
    ["Profile display name", { "src/users/profile.ts": `
export interface Profile { id: string; email: string; name: string }
export function publicProfile(p: Profile) {
  return { id: p.id, name: p.name };
}
export function displayName(p: Profile) {
  return p.name || "Customer " + p.id;
}
` }],
    ["Logger adds level", { "src/lib/log.ts": `
export function log(msg: string, data: Record<string, unknown> = {}, level = "info") {
  const safe = { ...data };
  delete safe.email;
  return \`[\${level}] \${msg} \${JSON.stringify(safe)}\`;
}
` }],
    ["Settings page", { "src/app/settings.ts": "export const settingsTitle = 'Settings';\n" }],
    ["Prompt: tone", { "prompts/support-agent.md": "You are Acme's support agent. Be brief and kind.\nNever reveal a customer's email.\n" }],
    ["README: dev commands", { "README.md": "# Acme SaaS\n\nInvoices, checkout and user profiles.\n\nRun `npm test`.\n" }],
    ["Add CLAUDE.md for agents", { "CLAUDE.md": "# Agent notes\n\n- Billing logic lives in `src/billing/refunds.ts` and `src/billing/invoices.ts`.\n- Run `npm test` before you finish.\n" }],
    ["Checkout: error copy", { "src/web/checkout.ts": `
import { charge } from "../billing/payments";
export function checkout(customerId: string, cents: number, token: string) {
  if (cents <= 0) throw new Error("Amount must be positive");
  if (!token) throw new Error("Payment token required");
  return charge(customerId, cents, token);
}
` }],
    ["Settings: export", { "src/app/settings.ts": "export const settingsTitle = 'Settings';\nexport const sections = ['profile', 'billing'];\n" }],
    ["Payments: return shape", { "src/billing/payments.ts": `
const seen = new Set<string>();
export function charge(customerId: string, cents: number, token: string) {
  if (seen.has(token)) return { ok: true, duplicate: true };
  seen.add(token);
  return { ok: true, duplicate: false, customerId, cents };
}
export function resetPayments() { seen.clear(); }
` }],
    ["Users: profile list", { "src/users/list.ts": "import type { Profile } from './profile';\nexport const byName = (a: Profile, b: Profile) => a.name.localeCompare(b.name);\n" }],
  ]),
];

// ---------------------------------------------------------------- api-py
const pyRefund = (window = 30) => `
def refund_allowed(paid_day: int, today_day: int, amount: int, charged: int) -> bool:
    if amount > charged:
        return False
    if today_day - paid_day > ${window}:
        return False
    return True
`;
const apiSteps = [
  { msg: "FastAPI-style service skeleton", files: {
      "app/__init__.py": "",
      "app/main.py": "ROUTES = {}\n\ndef route(path):\n    def deco(fn):\n        ROUTES[path] = fn\n        return fn\n    return deco\n",
      ".gitignore": "__pycache__/\n.coverage\ncoverage.json\n.pytest_cache/\n",
      "README.md": "# Acme API\n",
      "pyproject.toml": "[project]\nname = \"api-py\"\nversion = \"0.1.0\"\n\n[tool.pytest.ini_options]\ntestpaths = [\"tests\"]\npythonpath = [\".\"]\n",
    } },
  { msg: "Billing: refunds", files: { "app/billing/__init__.py": "", "app/billing/refunds.py": pyRefund() } },
  { msg: "Billing: invoices", files: { "app/billing/invoices.py": `
_store = {}

def create_invoice(customer_id, period, amount):
    key = (customer_id, period)
    if key in _store:
        return _store[key]
    _store[key] = {"customer_id": customer_id, "period": period, "amount": amount}
    return _store[key]

def reset():
    _store.clear()
` } },
  { msg: "Tests for refunds", files: { "tests/__init__.py": "", "tests/test_refunds.py": `
from app.billing.refunds import refund_allowed

def test_within_window():
    assert refund_allowed(1, 20, 5, 10)

def test_never_more_than_charged():
    assert not refund_allowed(1, 2, 15, 10)
` } },
  { msg: "Tests for invoices", files: { "tests/test_invoices.py": `
from app.billing import invoices

def test_no_duplicates():
    invoices.reset()
    invoices.create_invoice("A", "2026-03", 10)
    invoices.create_invoice("A", "2026-03", 10)
    assert len(invoices._store) == 1
` } },
  { msg: "Users: profile endpoint", files: { "app/users/__init__.py": "", "app/users/profile.py": `
def public_profile(p):
    return {"id": p["id"], "name": p["name"]}
` } },
  { msg: "Users tests", files: { "tests/test_profile.py": `
from app.users.profile import public_profile

def test_no_email():
    assert "email" not in public_profile({"id": 1, "name": "A", "email": "a@b.c"})
` } },
  { msg: "Logging helper", files: { "app/log.py": "def log(msg, **data):\n    data.pop('email', None)\n    return f'{msg} {data}'\n" } },
  { msg: "Prompt for triage agent", files: { "prompts/triage.md": "Classify the ticket. Never include customer emails.\n" } },
  { msg: "Old export helper", files: { "app/export_csv.py": "def export(rows):\n    return '\\n'.join(','.join(map(str, r)) for r in rows)\n" } },
  { msg: "Rename export helper", mv: [["app/export_csv.py", "app/exports.py"]] },
  { msg: "Drop unused exports", rm: ["app/exports.py"] },
  { msg: "Register routes", files: { "app/main.py": "ROUTES = {}\n\ndef route(path):\n    def deco(fn):\n        ROUTES[path] = fn\n        return fn\n    return deco\n\nfrom app.users import profile  # noqa: E402,F401\n" } },
  ...tweaks("", Array.from({ length: 14 }, (_, i) => [
    `Iterate on API (${i + 1})`,
    i % 3 === 0
      ? { "app/billing/refunds.py": pyRefund() + `\n# revision ${i}\n` }
      : i % 3 === 1
        ? { "app/users/profile.py": `\ndef public_profile(p):\n    return {"id": p["id"], "name": p["name"]}\n\n# v${i}\n` }
        : { "README.md": `# Acme API\n\nRun \`pytest\`. (rev ${i})\n` },
  ])),
  { msg: "Agent notes", files: { "CLAUDE.md": "# Agents\n\nRun `pytest` before you finish.\n" } },
];

// ---------------------------------------------------------------- svc-go
const goSteps = [
  { msg: "Go service skeleton", files: {
      "go.mod": "module example.com/svc\n\ngo 1.22\n",
      "main.go": "package main\n\nimport \"net/http\"\n\nfunc main() {\n\thttp.HandleFunc(\"/health\", health)\n\t_ = http.ListenAndServe(\":8080\", nil)\n}\n",
      "health.go": "package main\n\nimport \"net/http\"\n\nfunc health(w http.ResponseWriter, r *http.Request) { w.Write([]byte(\"ok\")) }\n",
      ".gitignore": "/cover.out\n",
      "README.md": "# svc\n",
    } },
  { msg: "Billing package", files: { "billing/refund.go": "package billing\n\nfunc RefundAllowed(paid, today, amount, charged int) bool {\n\tif amount > charged {\n\t\treturn false\n\t}\n\tif today-paid > 30 {\n\t\treturn false\n\t}\n\treturn true\n}\n" } },
  { msg: "Billing tests", files: { "billing/refund_test.go": "package billing\n\nimport \"testing\"\n\nfunc TestWindow(t *testing.T) {\n\tif !RefundAllowed(1, 20, 5, 10) {\n\t\tt.Error(\"want allowed\")\n\t}\n}\n\nfunc TestNeverMore(t *testing.T) {\n\tif RefundAllowed(1, 2, 15, 10) {\n\t\tt.Error(\"want refused\")\n\t}\n}\n" } },
  { msg: "Users package", files: { "users/profile.go": "package users\n\ntype Profile struct{ ID, Name, Email string }\n\nfunc Public(p Profile) map[string]string { return map[string]string{\"id\": p.ID, \"name\": p.Name} }\n" } },
  { msg: "Users tests", files: { "users/profile_test.go": "package users\n\nimport \"testing\"\n\nfunc TestNoEmail(t *testing.T) {\n\tif _, ok := Public(Profile{\"1\", \"A\", \"a@b\"})[\"email\"]; ok {\n\t\tt.Error(\"email leaked\")\n\t}\n}\n" } },
  { msg: "Logging", files: { "internal/log/log.go": "package log\n\nfunc Line(msg string) string { return msg }\n" } },
  { msg: "Temp metrics", files: { "metrics.go": "package main\n\nvar hits int\n" } },
  { msg: "Rename metrics", mv: [["metrics.go", "internal/metrics.go"]] },
  { msg: "Delete metrics", rm: ["internal/metrics.go"] },
  { msg: "Prompt for summariser", files: { "prompts/summary.md": "Summarise the invoice. No emails.\n" } },
  ...tweaks("", Array.from({ length: 16 }, (_, i) => [
    `Service polish ${i + 1}`,
    i % 2 === 0 ? { "health.go": `package main\n\nimport \"net/http\"\n\n// rev ${i}\nfunc health(w http.ResponseWriter, r *http.Request) { w.Write([]byte(\"ok\")) }\n` }
      : { "users/profile.go": `package users\n\n// rev ${i}\ntype Profile struct{ ID, Name, Email string }\n\nfunc Public(p Profile) map[string]string { return map[string]string{\"id\": p.ID, \"name\": p.Name} }\n` },
  ])),
  { msg: "Cover profile from CI run", files: { "testdata/cover.out": "mode: set\nexample.com/svc/billing/refund.go:3.49,4.20 1 1\nexample.com/svc/billing/refund.go:4.20,6.3 1 1\nexample.com/svc/billing/refund.go:7.2,7.20 1 1\nexample.com/svc/billing/refund.go:7.20,9.3 1 0\nexample.com/svc/billing/refund.go:10.2,10.13 1 1\n" } },
];

// ---------------------------------------------------------------- mono
const monoSteps = [
  { msg: "pnpm workspace", files: {
      "package.json": JSON.stringify({ name: "mono", private: true, type: "module", scripts: { test: "vitest run", build: "node -e \"console.log('build ok')\"" }, devDependencies: { vitest: "4.1.12", "@vitest/coverage-v8": "4.1.12" } }, null, 2) + "\n",
      "pnpm-workspace.yaml": "packages:\n  - 'packages/*'\n",
      ".gitignore": "node_modules/\ncoverage/\n",
      "README.md": "# mono\n",
      "vitest.config.js": "export default { test: { include: ['packages/*/test/**/*.test.js'], coverage: { provider: 'v8', reporter: ['lcov'], include: ['packages/*/src/**'] } } };\n",
    } },
  { msg: "core package", files: { "packages/core/package.json": '{ "name": "@mono/core", "type": "module", "main": "src/index.js" }\n', "packages/core/src/index.js": "export const money = (c) => (c / 100).toFixed(2);\n" } },
  { msg: "core test", files: { "packages/core/test/money.test.js": "import { it, expect } from 'vitest';\nimport { money } from '../src/index.js';\nit('formats cents', () => expect(money(1234)).toBe('12.34'));\n" } },
  { msg: "billing package", files: { "packages/billing/package.json": '{ "name": "@mono/billing", "type": "module" }\n', "packages/billing/src/invoice.js": "const s = new Set();\nexport function create(c, p) { const k = c + ':' + p; if (s.has(k)) return false; s.add(k); return true; }\n" } },
  { msg: "billing test", files: { "packages/billing/test/invoice.test.js": "import { it, expect } from 'vitest';\nimport { create } from '../src/invoice.js';\nit('no duplicate invoice', () => { expect(create('A','1')).toBe(true); expect(create('A','1')).toBe(false); });\n" } },
  { msg: "web package", files: { "packages/web/package.json": '{ "name": "@mono/web", "type": "module" }\n', "packages/web/src/checkout.js": "import { money } from '../../core/src/index.js';\nexport const label = (c) => 'Pay ' + money(c);\n" } },
  { msg: "web test", files: { "packages/web/test/checkout.test.js": "import { it, expect } from 'vitest';\nimport { label } from '../src/checkout.js';\nit('label', () => expect(label(500)).toBe('Pay 5.00'));\n" } },
  { msg: "billing refunds", files: { "packages/billing/src/refunds/window.js": "export const allowed = (p, t) => t - p <= 30;\n" } },
  { msg: "scratch util", files: { "packages/core/src/tmp.js": "export const x = 1;\n" } },
  { msg: "rename scratch util", mv: [["packages/core/src/tmp.js", "packages/core/src/ids.js"]] },
  { msg: "delete ids", rm: ["packages/core/src/ids.js"] },
  ...tweaks("", Array.from({ length: 15 }, (_, i) => [
    `Workspace change ${i + 1}`,
    { [`packages/${["core", "billing", "web"][i % 3]}/CHANGES.txt`]: `rev ${i}\n` },
  ])),
];

// ---------------------------------------------------------------- no-tests
const noTestSteps = [
  { msg: "Small JS app", files: { "package.json": '{ "name": "no-tests", "private": true, "type": "module", "scripts": { "build": "node build.js" } }\n', "build.js": "console.log('built');\n", "README.md": "# todo app\n", ".gitignore": "node_modules/\n" } },
  { msg: "Todo store", files: { "src/todos.js": "const todos = [];\nexport const add = (t) => { todos.push(t); return todos.length; };\nexport const all = () => [...todos];\n" } },
  { msg: "UI", files: { "src/ui/list.js": "import { all } from '../todos.js';\nexport const render = () => all().map((t) => '- ' + t).join('\\n');\n" } },
  { msg: "Accounts", files: { "src/accounts/login.js": "export const login = (u, p) => Boolean(u && p && p.length >= 8);\n" } },
  { msg: "Temp", files: { "src/old.js": "export const old = 1;\n" } },
  { msg: "Rename temp", mv: [["src/old.js", "src/legacy.js"]] },
  { msg: "Delete legacy", rm: ["src/legacy.js"] },
  ...tweaks("", Array.from({ length: 19 }, (_, i) => [
    `Tweak ${i + 1}`,
    i % 2 ? { "src/todos.js": `const todos = [];\n// rev ${i}\nexport const add = (t) => { todos.push(t); return todos.length; };\nexport const all = () => [...todos];\n` } : { "src/ui/list.js": `import { all } from '../todos.js';\n// rev ${i}\nexport const render = () => all().map((t) => '- ' + t).join('\\n');\n` },
  ])),
];

fs.mkdirSync(outDir, { recursive: true });
build("saas-ts", saasSteps);
build("api-py", apiSteps);
build("svc-go", goSteps);
build("mono", monoSteps);
build("no-tests", noTestSteps);
