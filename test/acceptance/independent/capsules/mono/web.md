---
title: Web
owners: [sam-founder]
covers:
  - "packages/web/**"
---

# Web

## intent I1
Checkout labels show the right price.

## contract C1 serves @I1
The label shows the amount in currency units.
checked-by: @label

## check label
run: npx vitest run packages/web
files: packages/web/test/**
