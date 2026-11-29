---
title: Invoices
owners: [sam-founder]
covers:
  - "app/billing/invoices.py"
  - "tests/test_invoices.py"
---

# Invoices

## intent I1
One invoice per customer per period.

## contract C1 serves @I1
Never create two invoices for the same customer and period.
checked-by: @no-duplicates

## check no-duplicates
run: python -m pytest -q tests/test_invoices.py
files: tests/test_invoices.py

## assumption A1
Fewer than 1,000 invoices per minute.
review-by: 2027-06-01
