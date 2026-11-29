// Writes the hand-authored capsule sets for api-py, svc-go, mono and no-tests
// (saas-ts's set is checked in as plain files next to this script).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fm = (title, covers) =>
  `---\ntitle: ${title}\nowners: [sam-founder]\ncovers:\n${covers.map((c) => `  - "${c}"`).join("\n")}\n---\n\n# ${title}\n`;

const sets = {
  "api-py": {
    "root.md": fm("Acme API", ["app/__init__.py", "app/main.py", "pyproject.toml", ".gitignore", "tests/__init__.py"]) +
      "\n## intent I1\nA small API that invoices customers and handles refunds correctly.\n",
    "billing.md": fm("Billing", ["app/billing/**", "tests/test_refunds.py"]) + `
## intent I1
Refunds follow the policy.

## contract C1 serves @I1
A refund never exceeds the amount charged, and only within 30 days.
checked-by: @refunds

## example E1 shows @C1
Paid day 1, refund 5 of 10 on day 20 -> allowed; 15 of 10 -> refused.

## check refunds
run: python -m pytest -q tests/test_refunds.py
files: tests/test_refunds.py

## decision D1 serves @C1
One pure function decides refunds.
rejected: manual refund approval by support staff in the admin panel

## context window
The 30-day window counts calendar days. {{ @C1 }}

## code refund-rule implements @C1
app/billing/refunds.py#refund_allowed
`,
    "billing/invoices.md": fm("Invoices", ["app/billing/invoices.py", "tests/test_invoices.py"]) + `
## intent I1
One invoice per customer per period.

## contract C1 serves @I1
Never create two invoices for the same customer and period.
checked-by: @no-duplicates

## check no-duplicates
run: python -m pytest -q tests/test_invoices.py
files: tests/test_invoices.py

## assumption A1
Fewer than 1,000 invoices per minute.
review-by: 2027-06-01
`,
    "users.md": fm("Users", ["app/users/**", "app/log.py", "tests/test_profile.py", "prompts/**"]) + `
## intent I1
Profiles never leak private details.

## contract C1 serves @I1
A public profile never contains the email.
checked-by: @profile

## check profile
run: python -m pytest -q tests/test_profile.py
files: tests/test_profile.py

## prompt triage
file: prompts/triage.md
`,
    "_concerns/pii.md": fm("Personal data", ["app/users/**", "app/log.py"]) +
      "\n## intent I1\nEmails never leak.\n\n## contract C1 serves @I1\nLog lines drop the email field.\n",
    "_concerns/payments.md": fm("Payments", ["app/billing/refunds.py", "app/billing/invoices.py"]) +
      "\n## intent I1\nMoney is never moved twice.\n\n## contract C1 serves @I1\nBilling writes are idempotent.\n",
  },
  "svc-go": {
    "root.md": fm("svc", ["main.go", "health.go", "go.mod", ".gitignore", "README.md", "testdata/**", "internal/**"]) +
      "\n## intent I1\nA small HTTP service for refunds and profiles.\n",
    "billing.md": fm("Billing", ["billing/**"]) + `
## intent I1
Refunds follow the policy.

## contract C1 serves @I1
A refund never exceeds the amount charged, and only within 30 days.
checked-by: @refunds

## example E1 shows @C1
Paid day 1, refund 5 of 10 on day 20 -> allowed.

## check refunds
run: go test ./billing/
files: billing/refund_test.go

## decision D1 serves @C1
Refund rule is a pure function.
rejected: manual approval in the admin panel

## context window
Days are calendar days. {{ @C1 }}

## code refund-rule implements @C1
billing/refund.go#RefundAllowed
`,
    "billing/rules.md": fm("Refund rules", ["billing/refund.go"]) +
      "\n## intent I1\nThe refund decision lives in one place.\n\n## contract C1 serves @I1\nRefundAllowed has no side effects.\n",
    "users.md": fm("Users", ["users/**", "prompts/**"]) + `
## intent I1
Profiles never leak private details.

## contract C1 serves @I1
Public never includes the email.
checked-by: @profile

## check profile
run: go test ./users/
files: users/profile_test.go

## prompt summary
file: prompts/summary.md
`,
    "_concerns/pii.md": fm("Personal data", ["users/**", "internal/log/**"]) +
      "\n## intent I1\nEmails never leak.\n\n## contract C1 serves @I1\nLog lines never include emails.\n",
  },
  mono: {
    "root.md": fm("mono", ["package.json", "pnpm-workspace.yaml", ".gitignore", "README.md", "vitest.config.js"]) +
      "\n## intent I1\nA workspace with core, billing and web packages.\n",
    "core.md": fm("Core", ["packages/core/**"]) +
      "\n## intent I1\nShared helpers.\n\n## contract C1 serves @I1\nmoney() formats cents with two decimals.\nchecked-by: @money\n\n## check money\nrun: npx vitest run packages/core\nfiles: packages/core/test/**\n",
    "billing.md": fm("Billing", ["packages/billing/**"]) + `
## intent I1
Invoices are unique.

## contract C1 serves @I1
Never two invoices for one customer and period.
checked-by: @invoice

## example E1 shows @C1
create("A", "1") twice -> the second returns false.

## check invoice
run: npx vitest run packages/billing
files: packages/billing/test/**

## decision D1 serves @C1
Use an in-memory set.
rejected: a Redis lock

## context keys
Key is customer plus period. {{ @C1 }}

## code create implements @C1
packages/billing/src/invoice.js#create
`,
    "billing/refunds.md": fm("Refunds", ["packages/billing/src/refunds/**"]) +
      "\n## intent I1\nRefund window is 30 days.\n\n## contract C1 serves @I1\nallowed(p, t) is true only when t - p <= 30.\n",
    "web.md": fm("Web", ["packages/web/**"]) +
      "\n## intent I1\nCheckout labels show the right price.\n\n## contract C1 serves @I1\nThe label shows the amount in currency units.\nchecked-by: @label\n\n## check label\nrun: npx vitest run packages/web\nfiles: packages/web/test/**\n",
    "_concerns/payments.md": fm("Payments", ["packages/billing/src/invoice.js", "packages/web/src/checkout.js"]) +
      "\n## intent I1\nCustomers pay the right amount once.\n\n## contract C1 serves @I1\nPrices shown equal prices charged.\n",
  },
  "no-tests": {
    "root.md": fm("Todo app", ["package.json", "build.js", "README.md", ".gitignore"]) +
      "\n## intent I1\nPeople keep a simple list of things to do.\n",
    "todos.md": fm("Todos", ["src/todos.js"]) + `
## intent I1
Todos are stored in the order they were added.

## contract C1 serves @I1
add() returns the new length of the list.

## example E1 shows @C1
Empty list, add("milk") -> 1.

## decision D1 serves @C1
Keep todos in memory.
rejected: localStorage persistence

## context order
Order matters. {{ @C1 }}

## code add implements @C1
src/todos.js#add
`,
    "todos/ui.md": fm("List UI", ["src/ui/**"]) +
      '\n## intent I1\nShow todos as a bullet list.\n\n## contract C1 serves @I1\nEach todo renders as "- " plus its text.\n',
    "accounts.md": fm("Accounts", ["src/accounts/**"]) +
      "\n## intent I1\nOnly real users log in.\n\n## contract C1 serves @I1\nPasswords shorter than 8 characters are refused.\n",
    "_concerns/auth.md": fm("Auth", ["src/accounts/**", "src/ui/**"]) +
      "\n## intent I1\nLogin rules are consistent.\n\n## contract C1 serves @I1\nNo page shows data before login.\n",
  },
};

for (const [fixture, files] of Object.entries(sets)) {
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(here, fixture, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
}
console.log("capsule sets written");
