# Second review: Phase 3 review fixes (read-only, then run checks)

Review `git diff HEAD~1..HEAD` in /root/projects/876-projects against `plans/software-understanding/reports/review-phase3.md` (the findings) and `plans/software-understanding/reports/fix-phase3-review-report.md` (the claims). Do not trust the report: read the code.

1. For each Blocker 1 to 6, confirm in code that the fix really closes the failure scenario. Try to break it: private-project non-member, viewer role, worker with a different project grant, service key without an actor, cursor and link ids from another project or tenant. Name any route or tool still unguarded (grep every router and MCP operation added in 5cec5894..HEAD).
2. Read migration.sql again top to bottom: Run-scoped fold, continuation notes kept, canceled mapped, FK actions, rerun safety. Look for new data-loss paths.
3. Confirm the deleted tests listed in finding 12 were restored, and no other test was deleted, skipped or loosened (`git diff 5cec5894..HEAD` on test files).
4. Run these one at a time with --maxWorkers=1, no dev server, no real database, never a migration: the new suites the report names, `pnpm check:database`, `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema`, and the API and MCP typechecks (note: 252 API type errors predate the branch, PROJ-162: only report new ones). Free disk is tight: do not install or build anything large.
Do not edit any file except the report. Do not commit.

Write `plans/software-understanding/reports/review-phase3-fixes.md`: Blocker / Should fix / Nit with file:line and failure scenario, then the commands you ran with their results, and what you did not read.
