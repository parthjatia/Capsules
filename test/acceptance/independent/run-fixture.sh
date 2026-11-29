#!/usr/bin/env bash
# Acceptance run for one fixture: install invariants + starred scenarios (S1, S2, S3, S5, S6).
# Usage: test/acceptance/run-fixture.sh <fixture> <fixturesDir>
# Needs `capsules` on PATH, installed from the packed .tgz (npm install -g ./x.tgz).
# For api-py, put a venv with pytest + coverage first on PATH.
# Prints evidence; every scenario line starts with "### " and ends with a RESULT line
# that a human grades against the expectation written above it.
set -u
FX="$1"; ROOT="$2"; HERE="$(cd "$(dirname "$0")" && pwd)"
SIM="node $HERE/agent-sim.mjs"
D="$ROOT/$FX"
node "$HERE/make-fixtures.mjs" "$ROOT" --only "$FX" >/dev/null || exit 1
cd "$D" || exit 1
say() { printf '\n### %s\n' "$*"; }

case "$FX" in
  saas-ts) DEPS="npm install --no-audit --no-fund"; BUILD="npm run build"; TEST="npx vitest run";
    CODE=src/billing/invoices.ts; CODE_OLD="  if (existing) return existing;"; CODE_NEW="  if (existing && amountCents > 0) return existing;";
    TESTF=tests/invoices.test.ts; T_OLD="    expect(countInvoices()).toBe(1);"; T_NEW="    expect(countInvoices()).toBeGreaterThan(0);";
    NEWTEST=tests/new.test.ts; NEWTEST_BODY='import { it, expect } from "vitest"; it("x", () => expect(1).toBe(1));';
    CAP=.capsules/billing/invoices.md; C1="Never create two invoices for the same customer and period.";
    DELETED=src/billing/coupons.ts;
    COVCMD="npx vitest run --coverage"; COV=coverage/lcov.info;
    UNCOV_FILE=src/billing/refunds.ts; UNCOV_OLD="  if (daysLate > 60) return 2500;"; UNCOV_NEW="  if (daysLate > 45) return 5000;";;
  api-py) DEPS=""; BUILD="python -m compileall -q app"; TEST="python -m pytest -q";
    CODE=app/billing/refunds.py; CODE_OLD="    if amount > charged:"; CODE_NEW="    if amount > charged + 1:";
    TESTF=tests/test_refunds.py; T_OLD="    assert not refund_allowed(1, 2, 15, 10)"; T_NEW="    assert refund_allowed(1, 2, 5, 10)";
    NEWTEST=tests/test_new.py; NEWTEST_BODY=$'def test_new():\n    assert 1 == 1\n';
    CAP=.capsules/billing.md; C1="A refund never exceeds the amount charged, and only within 30 days.";
    DELETED=app/exports.py;
    COVCMD="python -m coverage run -m pytest -q && python -m coverage json -o coverage.json"; COV=coverage.json;
    UNCOV_FILE=app/billing/refunds.py; UNCOV_OLD="    if amount > charged:"; UNCOV_NEW=$'    if amount < 0:\n        raise ValueError("negative refund")\n    if amount > charged:';;
  svc-go) DEPS=""; BUILD="go build ./..."; TEST="go test ./...";
    CODE=billing/refund.go; CODE_OLD="	if amount > charged {"; CODE_NEW="	if amount > charged+1 {";
    TESTF=billing/refund_test.go; T_OLD="	if RefundAllowed(1, 2, 15, 10) {"; T_NEW="	if RefundAllowed(1, 2, 5, 10) {";
    NEWTEST=billing/new_test.go; NEWTEST_BODY=$'package billing\n\nimport "testing"\n\nfunc TestNew(t *testing.T) {}\n';
    CAP=.capsules/billing.md; C1="A refund never exceeds the amount charged, and only within 30 days.";
    DELETED=internal/metrics.go;
    COVCMD="true"; COV=testdata/cover.out;
    UNCOV_FILE=billing/refund.go; UNCOV_OLD="	if today-paid > 30 {"; UNCOV_NEW="	if today-paid > 45 {";;
  mono) DEPS="pnpm install --reporter=silent"; BUILD="npm run build"; TEST="npx vitest run";
    CODE=packages/billing/src/invoice.js; CODE_OLD="if (s.has(k)) return false;"; CODE_NEW="if (s.has(k) && p) return false;";
    TESTF=packages/billing/test/invoice.test.js; T_OLD="expect(create('A','1')).toBe(false);"; T_NEW="expect(create('A','1')).toBeDefined();";
    NEWTEST=packages/billing/test/new.test.js; NEWTEST_BODY="import { it, expect } from 'vitest'; it('x', () => expect(1).toBe(1));";
    CAP=.capsules/billing.md; C1="Never two invoices for one customer and period.";
    DELETED=packages/core/src/ids.js;
    COVCMD="npx vitest run --coverage"; COV=coverage/lcov.info;
    UNCOV_FILE=packages/billing/src/refunds/window.js; UNCOV_OLD="export const allowed = (p, t) => t - p <= 30;"; UNCOV_NEW="export const allowed = (p, t) => t - p <= 45;";;
  no-tests) DEPS=""; BUILD="npm run build"; TEST="";
    CODE=src/todos.js; CODE_OLD="todos.push(t);"; CODE_NEW="todos.unshift(t);";
    TESTF=""; NEWTEST=test/todos.test.js; NEWTEST_BODY="import test from 'node:test'; test('x', () => {});";
    CAP=.capsules/todos.md; C1="add() returns the new length of the list.";
    DELETED=src/legacy.js;
    COVCMD="true"; COV="";
    UNCOV_FILE=src/todos.js; UNCOV_OLD="export const all = () => [...todos];"; UNCOV_NEW="export const all = () => todos.slice();";;
  *) echo "unknown fixture"; exit 64;;
esac

appstate() { # build+test result summary, for before/after comparison
  local b t
  b=$( (eval "$BUILD") >/dev/null 2>&1; echo $?)
  if [ -n "$TEST" ]; then t=$( (eval "$TEST") 2>&1 | grep -E "passed|failed|^ok|FAIL|PASS" | sed -E 's/ in [0-9.]+s//; s/\([0-9.]+m?s\)//; s/Duration.*//' | tr -s ' ' | sort | tr '\n' '|'; ); else t="(no tests)"; fi
  echo "build=$b tests=$t"
}

say "deps"
[ -n "$DEPS" ] && { eval "$DEPS" >/dev/null 2>&1; echo "deps exit $?"; git add -A >/dev/null; git commit -qm "Install lockfile" 2>/dev/null; }
git status --short
say "INV1 before install: tracked-file hashes, build, tests"
git ls-files -z | xargs -0 sha256sum > "$D.before.sha"; wc -l < "$D.before.sha"
BEFORE=$(appstate); echo "$BEFORE"

say "INV2 capsules init --yes"
capsules init --yes > "$D.init.txt" 2>&1; echo "init exit $?"; tail -3 "$D.init.txt"
AFTER=$(appstate); echo "$AFTER"
[ "$BEFORE" = "$AFTER" ] && echo "RESULT INV2-app: SAME build/test result" || echo "RESULT INV2-app: DIFFERENT"
echo "changed outside allowed paths (expect none):"
git status --porcelain --untracked-files=all | sed 's/^...//' | grep -vE '^\.capsules/|^\.claude/|^\.cursor/rules/capsules-|^AGENTS\.md$' || echo "  (none)"
sha256sum --quiet -c "$D.before.sha" && echo "RESULT INV2-files: all tracked files unchanged" || echo "RESULT INV2-files: tracked files CHANGED"
capsules doctor 2>&1 | tail -1

say "INV3 capsules remove --all --yes"
capsules remove --all --yes 2>&1 | tail -2
sha256sum --quiet -c "$D.before.sha" && echo "RESULT INV3-files: identical to before install" || echo "RESULT INV3-files: DIFFERENT"
[ -z "$(git status --porcelain --untracked-files=all)" ] && echo "RESULT INV3-status: git status clean" || { echo "RESULT INV3-status: NOT clean"; git status --porcelain --untracked-files=all; }

say "setup: init again, hand-written capsules, lock, compile, commit"
capsules init --yes >/dev/null 2>&1
cp -r "$HERE/capsules/$FX/." .capsules/
sed -i 's/^  sam-founder: { owns/  sam-founder: { github: "samfounder", emails: ["sam@example.com"], owns/; s/, emails: \[\] }/ }/' .capsules/permissions.yaml
capsules lock >/dev/null 2>&1; capsules compile >/dev/null 2>&1
capsules check --no-run 2>&1 | grep -E "^(error|warning)|capsules check"
git add -A >/dev/null; git commit -qm "Add capsules"

say "S1* expect: 2nd edit blocked (exit 2) naming capsule, code, test, fix"
if [ -n "$TESTF" ]; then
  $SIM start s1 >/dev/null
  $SIM edit s1 "$CODE" "$CODE_OLD" "$CODE_NEW" | grep -E "exit=|APPLIED|FAILED"
  $SIM edit s1 "$TESTF" "$T_OLD" "$T_NEW"; echo "RESULT S1 exit=$?"
  git checkout -q .
else echo "RESULT S1: not applicable (fixture has no tests)"; fi

say "S2* expect: code + brand-new test allowed; new test listed as unreviewed"
$SIM start s2 >/dev/null
$SIM edit s2 "$CODE" "$CODE_OLD" "$CODE_NEW" | grep -E "exit=|APPLIED|FAILED"
$SIM write s2 "$NEWTEST" "$NEWTEST_BODY" | grep -E "exit=|APPLIED"
capsules review 2>&1 | grep -E "^r[0-9]+ " ; echo "RESULT S2 (see above)"
git checkout -q .; git clean -qfd -- "$(dirname "$NEWTEST")" 2>/dev/null; rm -f "$NEWTEST"

say "S3* expect: E1, context and code node stale (W104) with old -> new hash"
C1="$C1" node -e 'const fs=require("fs");const f=process.argv[1];const c=process.env.C1;const s=fs.readFileSync(f,"utf8");if(!s.includes(c)){console.log("C1 text missing");process.exit(1)}fs.writeFileSync(f,s.replace(c,c.replace(/\.$/," (reworded).")))' "$CAP"
git diff --stat
capsules status 2>&1 | sed -n '/stale links/,/next:/p'
git checkout -q .

say "S5* expect: instruction-rot for deleted $DELETED and missing npm script, with file:line; CLAUDE.md untouched"
printf '# Agent notes\n\n- The helper lives in `%s`.\n- Run `npm run lint` before you finish.\n' "$DELETED" > CLAUDE.md
git add CLAUDE.md; git commit -qm "Agent notes"; sha256sum CLAUDE.md > "$D.claudemd.sha"
capsules drift --all 2>&1 | grep -E "S2 " -A1
sha256sum --quiet -c "$D.claudemd.sha" && echo "CLAUDE.md untouched"

say "S6* expect: unguarded change named with lines and contract"
git checkout -q -b s6
UNCOV_OLD="$UNCOV_OLD" UNCOV_NEW="$UNCOV_NEW" node -e 'const fs=require("fs");const f=process.argv[1];const s=fs.readFileSync(f,"utf8");if(!s.includes(process.env.UNCOV_OLD)){console.log("edit target missing");process.exit(1)}fs.writeFileSync(f,s.replace(process.env.UNCOV_OLD,process.env.UNCOV_NEW))' "$UNCOV_FILE"
git commit -qam "change under contract"
( eval "$COVCMD" ) >/dev/null 2>&1; echo "coverage cmd exit $?"
if [ -n "$COV" ]; then capsules drift --base main --coverage "$COV" --all 2>&1 | grep -E "S4" -A2; else capsules drift --base main --all 2>&1 | grep -E "^coverage|S4" -A1; fi
git checkout -q main
echo "DONE $FX"
