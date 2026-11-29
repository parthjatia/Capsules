---
title: Invoices
owners: [sam-founder]
covers:
  - "src/billing/invoices.ts"
  - "tests/invoices.test.ts"
---

# Invoices

## intent I1
Each customer is invoiced exactly once per billing period.

## contract C1 serves @I1
Never create two invoices for the same customer and period.
checked-by: @no-duplicates

## example E1 shows @C1
Customer A, period 2026-03, two createInvoice calls -> one invoice.
checked-by: @no-duplicates

## check no-duplicates
run: npx vitest run tests/invoices.test.ts
files: tests/invoices.test.ts

## assumption A1
Fewer than 1,000 invoices per minute, so an in-memory map is enough.
review-by: 2026-10-01

## decision D1 serves @C1 assumes @A1
Key invoices by customer id plus period.
rejected: a database unique index on customer and period (we have no database yet)

## context idempotency derived-from @D1
The invoice key is customerId + ":" + period. Always pass both. {{ @C1 }}

## code create-invoice implements @C1
src/billing/invoices.ts#createInvoice
