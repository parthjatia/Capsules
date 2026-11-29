---
title: Payments
owners: [sam-founder]
covers:
  - "src/billing/payments.ts"
  - "src/web/checkout.ts"
---

# Payments

## intent I1
A card is never charged twice for one checkout.

## contract C1 serves @I1
Charging the same payment token twice is a no-op.
checked-by: @no-double-charge

## check no-double-charge
run: npx vitest run tests/payments.test.ts
files: tests/payments.test.ts
