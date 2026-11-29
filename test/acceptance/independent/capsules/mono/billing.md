---
title: Billing
owners: [sam-founder]
covers:
  - "packages/billing/**"
---

# Billing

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
