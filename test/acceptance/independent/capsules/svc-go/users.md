---
title: Users
owners: [sam-founder]
covers:
  - "users/**"
  - "prompts/**"
---

# Users

## intent I1
Profiles never leak private details.

## contract C1 serves @I1
Public never includes the email.
checked-by: @profile

## check profile
run: go test ./users/
files: users/profile_test.go

## prompt summary
file: prompts/summary.md
