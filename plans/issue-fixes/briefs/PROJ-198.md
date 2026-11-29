# Fix PROJ-198

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### eight76 heavy drops any check that runs longer than about 2 minutes

**Observed 2026-11-28 on hz-main by a PROJ-188 worker:** `eight76 heavy --class test -- sleep 150` exits 75 after about 2m20s with "Operation lease or daemon connection lost", even without `--lock`. The suspected cause is the `verifyAdmission` poll of `heavy.status` no longer returning `admitted`. Every suite longer than 2 minutes fails under heavy, so workers run checks directly.

**Impact:** with checks running directly, three workers on a 7 GB host OOM-killed each other's typecheck and vitest processes. Four lanes were lost that day (see PROJ-191).

**Expected:** a heavy lease holds for the whole command, and heavy commands are admitted against free memory.

**Proof:** `eight76 heavy --class test -- sleep 300` exits 0, with a test covering lease renewal.

(PROJ-198)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-198.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.
