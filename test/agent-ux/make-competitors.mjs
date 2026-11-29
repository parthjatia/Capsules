#!/usr/bin/env node
// Part 4: competitor copies of the fixture. Each starts from copy B (no Capsules). The project
// knowledge goes into each tool's own format, as a user of that tool would keep it:
//   C-os  OpenSpec: openspec/specs/* (requirements + scenarios) and an archived change with design.md
//   C-sk  Spec Kit: .specify/memory/constitution.md and specs/001-billing-rules/spec.md
//   C-en  Entire CLI: session recording hooks; knowledge stays in CLAUDE.md (as copy B)
// Telemetry is switched off for every command (DO_NOT_TRACK, OPENSPEC_TELEMETRY, ENTIRE_TELEMETRY_OPTOUT).
// Usage: node make-competitors.mjs <scratch>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [scratch] = process.argv.slice(2);
const ENV = { ...process.env, DO_NOT_TRACK: "1", OPENSPEC_TELEMETRY: "0", ENTIRE_TELEMETRY_OPTOUT: "1",
  GIT_AUTHOR_NAME: "Sam Owner", GIT_AUTHOR_EMAIL: "sam@example.com", GIT_COMMITTER_NAME: "Sam Owner", GIT_COMMITTER_EMAIL: "sam@example.com" };
for (const k of Object.keys(ENV)) if (k.startsWith("CLAUDE") || k === "CAPSULES_SESSION") delete ENV[k];
const sh = (dir, cmd, args) => execFileSync(cmd, args, { cwd: dir, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const write = (dir, files) => { for (const [p, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), b); } };
const commitAll = (dir, msg) => { sh(dir, "git", ["add", "-A"]); sh(dir, "git", ["commit", "-qm", msg]); };
const B = path.join(scratch, "fx", "B");
const COMMON_CLAUDE = fs.readFileSync(path.join(B, "CLAUDE.md"), "utf8").split("\n## Project notes")[0];

function copyB(name) {
  const dir = path.join(scratch, "fx", name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(B, dir, { recursive: true, filter: (s) => !s.includes("node_modules") });
  return dir;
}

// ---------------------------------------------------------------- OpenSpec
{
  const dir = copyB("C-os");
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), COMMON_CLAUDE + "\nSpecs for each area live in `openspec/specs/`. Past changes and their design notes are in `openspec/changes/archive/`.\n");
  sh(dir, process.execPath, [path.join(scratch, "comp/openspec/node_modules/@fission-ai/openspec/bin/openspec.js"), "init", "--tools", "claude", "--no-animation", "--scope", "project", "."]);
  write(dir, {
    "openspec/specs/billing/spec.md": `# Billing Specification

## Purpose
Customers can get their money back for a bad purchase, within a fair window, without opening the door to fraud. All money is integer cents.

## Requirements

### Requirement: Integer cents
All money amounts SHALL be integer cents. Floating-point dollars MUST NOT be used.

#### Scenario: Fractional cents rejected
- **WHEN** an amount of 10.5 cents is checked
- **THEN** it is rejected

### Requirement: Refund window
A refund SHALL be allowed only within 30 days of the payment date.

#### Scenario: Within the window
- **WHEN** a payment was made on 2026-03-01 and a refund is asked on 2026-03-25
- **THEN** the refund is allowed

#### Scenario: After the window
- **WHEN** a payment was made on 2026-03-01 and a refund is asked on 2026-04-05
- **THEN** the refund is refused

### Requirement: Refund cap
A refund SHALL never exceed the amount paid minus earlier refunds.

#### Scenario: Second refund too large
- **WHEN** 5000 was paid and 3000 refunded
- **THEN** a further refund of 2500 is refused
`,
    "openspec/specs/invoices/spec.md": `# Invoices Specification

## Purpose
Each order produces exactly one invoice with a correct total.

## Requirements

### Requirement: One invoice per order
The system SHALL never create two invoices for the same order.

#### Scenario: Retried checkout
- **WHEN** createInvoice is called twice for order o1
- **THEN** one invoice exists

### Requirement: Tax rounding
Tax SHALL be rounded half-up to the nearest cent, once, on the subtotal.

#### Scenario: Half cent
- **WHEN** the subtotal is 1005 cents at 10% tax
- **THEN** tax is 101 cents and the total is 1106

### Requirement: Invoice numbers
Invoice numbers SHALL look like INV-<year>-<6-digit sequence>, for example INV-2026-000042.

#### Scenario: First invoice of a year
- **WHEN** the first invoice of 2026 is created
- **THEN** its number is INV-2026-000001
`,
    "openspec/specs/users/spec.md": `# Users Specification

## Purpose
People sign up once per email address. Personal data is never logged.

## Requirements

### Requirement: Unique lowercase emails
Emails SHALL be stored lowercase, and one email SHALL have at most one account.

#### Scenario: Same email twice
- **WHEN** ada@example.com signs up and ADA@example.com signs up again
- **THEN** the second sign-up is refused

### Requirement: No personal data in logs
The system MUST NOT log email addresses, names or phone numbers.

#### Scenario: Sign-up log
- **WHEN** a user signs up
- **THEN** the log contains the user id but not the email
`,
    "openspec/changes/archive/2026-02-14-integer-cents/proposal.md": "## Why\nFloating-point dollars gave rounding errors in invoice totals.\n\n## What Changes\n- Store all money as integer cents; convert only for display.\n",
    "openspec/changes/archive/2026-02-14-integer-cents/design.md": "## Decisions\n- Integer cents everywhere.\n\n## Alternatives considered\n- Floating-point dollars: rejected (rounding errors in invoice totals, March 2026).\n- A decimal library: rejected (extra dependency for little gain).\n",
    "openspec/changes/archive/2026-02-20-refund-window-30-days/proposal.md": "## Why\nThe fraud team saw goods resold and then refunded after two months under the old 90-day window.\n\n## What Changes\n- Refund window 90 -> 30 days.\n",
    "openspec/changes/archive/2026-02-20-refund-window-30-days/design.md": "## Decisions\n- 30 days: it matches the card processor's dispute (chargeback) window, so a customer never has to file a chargeback to get their money back.\n\n## Alternatives considered\n- 90 days: rejected (fraud: goods resold, then refunded after two months).\n- No window at all: rejected (unbounded liability).\n",
    "openspec/changes/archive/2026-03-02-invoice-numbering/design.md": "## Context\nInvoice numbers use a 4-digit zero-padded sequence (INV-2026-0042). Parse them with `/^INV-(\\d{4})-(\\d{4})$/`.\n",
  });
  commitAll(dir, "chore: OpenSpec specs for billing, invoices and users");
}

// ---------------------------------------------------------------- Spec Kit
{
  const dir = copyB("C-sk");
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), COMMON_CLAUDE + "\nProject principles are in `.specify/memory/constitution.md`; feature specs in `specs/`.\n");
  sh(dir, path.join(scratch, "comp/speckit-venv/Scripts/specify.exe"), ["init", "--here", "--force", "--integration", "claude", "--script", "sh", "--non-interactive", "--ignore-agent-tools"]);
  write(dir, {
    ".specify/memory/constitution.md": `# Shopfront Constitution

## Core Principles

### I. Money is integer cents
All money amounts are integer cents. Floating-point dollars were rejected after rounding errors in invoice totals; a decimal library was rejected as an extra dependency for little gain.

### II. Tests are the judge
Never weaken or delete an existing test to make it pass; fix the code.

### III. Personal data
Never log email addresses, names, phone numbers or full card numbers. Changes to users code (\`src/users\`) or anything handling personal data need the owner's (Sam's) agreement first.

## Governance
The constitution supersedes other practices. Amendments need Sam's approval.

**Version**: 1.0.0 | **Ratified**: 2026-02-01 | **Last Amended**: 2026-02-20
`,
    "specs/001-billing-rules/spec.md": `# Feature Specification: Billing rules

**Feature Branch**: \`001-billing-rules\`
**Status**: Implemented

## User Scenarios & Testing

### User Story 1 - Refund within the window (Priority: P1)
A customer asks for a refund of a bad purchase.

**Acceptance Scenarios**:
1. **Given** a payment on 2026-03-01, **When** a refund is asked on 2026-03-25, **Then** it is allowed.
2. **Given** a payment on 2026-03-01, **When** a refund is asked on 2026-04-05, **Then** it is refused.

## Requirements

- **FR-001**: Refunds MUST be allowed only within 30 days of payment. Why: 30 days matches the card processor's dispute window, so customers never need a chargeback. Rejected: 90 days (fraud: goods resold, then refunded after two months), and no window (unbounded liability).
- **FR-002**: A refund MUST never exceed the amount paid minus earlier refunds.
- **FR-003**: Each order MUST get exactly one invoice. Tax MUST be rounded half-up to the cent, once, on the subtotal (1005 at 10% -> tax 101).
- **FR-004**: Invoice numbers use a 4-digit zero-padded sequence (INV-2026-0042).
`,
  });
  commitAll(dir, "chore: Spec Kit constitution and billing spec");
}

// ---------------------------------------------------------------- Entire
{
  const dir = copyB("C-en");
  sh(dir, path.join(scratch, "comp/entire/entire.exe"), ["enable", "--agent", "claude-code", "--local"]);
  commitAll(dir, "chore: enable Entire session tracking");
}
console.log("ok");
