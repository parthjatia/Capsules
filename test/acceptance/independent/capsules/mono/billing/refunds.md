---
title: Refunds
owners: [sam-founder]
covers:
  - "packages/billing/src/refunds/**"
---

# Refunds

## intent I1
Refund window is 30 days.

## contract C1 serves @I1
allowed(p, t) is true only when t - p <= 30.
