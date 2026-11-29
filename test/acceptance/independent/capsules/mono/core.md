---
title: Core
owners: [sam-founder]
covers:
  - "packages/core/**"
---

# Core

## intent I1
Shared helpers.

## contract C1 serves @I1
money() formats cents with two decimals.
checked-by: @money

## check money
run: npx vitest run packages/core
files: packages/core/test/**
