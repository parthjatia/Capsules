---
title: Personal data
owners: [sam-founder]
covers:
  - "src/users/**"
  - "src/lib/log.ts"
  - "prompts/**"
---

# Personal data

## intent I1
Customer emails never leak into logs, public pages or agent prompts.

## contract C1 serves @I1
Log lines never contain the email field.
