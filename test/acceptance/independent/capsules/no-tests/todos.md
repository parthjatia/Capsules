---
title: Todos
owners: [sam-founder]
covers:
  - "src/todos.js"
---

# Todos

## intent I1
Todos are stored in the order they were added.

## contract C1 serves @I1
add() returns the new length of the list.

## example E1 shows @C1
Empty list, add("milk") -> 1.

## decision D1 serves @C1
Keep todos in memory.
rejected: localStorage persistence

## context order
Order matters. {{ @C1 }}

## code add implements @C1
src/todos.js#add
