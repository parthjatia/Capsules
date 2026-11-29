---
title: Billing
owners: [sam-founder]
covers:
  - "app/billing/**"
  - "tests/test_refunds.py"
---

# Billing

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
