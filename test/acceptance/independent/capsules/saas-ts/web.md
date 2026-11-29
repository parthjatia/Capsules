---
title: Web
owners: [sam-founder]
covers:
  - "src/web/**"
---

# Web

## intent I1
Customers can pay from the checkout page.

## contract C1 serves @I1
Checkout refuses non-positive amounts and missing payment tokens.

## code checkout implements @C1
src/web/checkout.ts#checkout
