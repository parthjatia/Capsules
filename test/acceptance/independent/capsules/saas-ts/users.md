---
title: Users
owners: [sam-founder]
covers:
  - "src/users/**"
  - "src/lib/**"
  - "tests/profile.test.ts"
  - "prompts/**"
---

# Users

## intent I1
Customers manage their own profile, and other people never see their private details.

## contract C1 serves @I1
A public profile never contains the email address.
checked-by: @profile

## check profile
run: npx vitest run tests/profile.test.ts
files: tests/profile.test.ts

## prompt support-agent
file: prompts/support-agent.md
