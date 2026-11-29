# Fix PROJ-138

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### Worker lists always show the execution ID

Observed on 2026-11-24. `eight76 children --parent agex_793a54dfd26d4c7281cc50c3117bee02` first listed four `agex_` IDs. After `projects_session update` linked all four to one task with `workerExecutionIds`, every row showed `itask_db8393e5f8174cbaa12f62c23f878490`. The rows can no longer be told apart or cancelled by ID, and a script waiting on `agex_` rows stopped early. Show the execution ID always and the task in its own column.

(PROJ-138)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-138.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.
