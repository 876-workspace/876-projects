# Fix PROJ-129

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### fleet-reap reports and clears a full /tmp on fleet machines

On 2026-11-23 hz-main's /tmp (a 3.8 GB memory disk) was full at 100%. Test runs then died: one lost 68 files, one ended with no results. The same files ran normally once temp files went to disk, so a full /tmp is the likely cause. fleet-reap checks the main disk only. It should report /tmp usage, clear stale Vitest transform folders that no process has open, and point worker test runs at a disk temp folder. About 1.8 GB was /tmp/.pnpm-store, owner unknown.

(PROJ-129)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-129.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.
