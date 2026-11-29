---
title: Billing
owners: [sam-founder]
covers:
  - "billing/**"
---

# Billing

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
