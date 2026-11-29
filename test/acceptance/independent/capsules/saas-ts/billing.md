---
title: Billing
owners: [sam-founder]
covers:
  - "src/billing/**"
  - "tests/refunds.test.ts"
  - "tests/payments.test.ts"
---

# Billing

## intent I1
Money moves correctly: customers pay what they agreed, and refunds follow the policy.

## contract C1 serves @I1
A refund never exceeds the amount charged, and is only allowed within 30 days of payment.
checked-by: @refunds

## example E1 shows @C1
Paid on day 1, refund of 500 of 1000 on day 20 -> allowed. Refund of 1500 of 1000 -> refused.
checked-by: @refunds

## check refunds
run: npx vitest run tests/refunds.test.ts
files: tests/refunds.test.ts

## decision D1 serves @C1
Refund rules live in one pure function, refundAllowed, so they are easy to test.
rejected: let support staff approve refunds by hand in the admin panel (slow, inconsistent, no audit trail)

## code refund-rule implements @C1
src/billing/refunds.ts#refundAllowed
