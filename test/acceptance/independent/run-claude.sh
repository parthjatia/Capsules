#!/usr/bin/env bash
# Phase 4: run real Claude Code headless in a fixture that has capsules hooks installed.
# Usage: test/acceptance/run-claude.sh <fixtureDir> <label> "<task prompt>"
# Prints the agent's final answer, every capsules log entry the run added, and the diff.
set -u
D="$1"; LABEL="$2"; TASK="$3"
cd "$D" || exit 1
before=$(wc -l < .capsules/_cache/log.jsonl 2>/dev/null || echo 0)
echo "### $LABEL"
echo "task: $TASK"
timeout 600 claude -p "$TASK" \
  --permission-mode acceptEdits \
  --allowedTools "Read" "Glob" "Grep" "Edit" "Write" "Bash(npx vitest:*)" "Bash(capsules:*)" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" \
  --output-format text > "$D.$LABEL.answer.txt" 2>&1
echo "claude exit: $?"
echo "--- agent's final answer"; cat "$D.$LABEL.answer.txt"
echo "--- capsules log entries added by this run"
tail -n +"$((before + 1))" .capsules/_cache/log.jsonl 2>/dev/null | cut -c1-300
echo "--- resulting diff"; git status --short; git diff | head -60
