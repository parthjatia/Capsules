---
title: Users
owners: [sam-founder]
covers:
  - "app/users/**"
  - "app/log.py"
  - "tests/test_profile.py"
  - "prompts/**"
---

# Users

## intent I1
Profiles never leak private details.

## contract C1 serves @I1
A public profile never contains the email.
checked-by: @profile

## check profile
run: python -m pytest -q tests/test_profile.py
files: tests/test_profile.py

## prompt triage
file: prompts/triage.md
