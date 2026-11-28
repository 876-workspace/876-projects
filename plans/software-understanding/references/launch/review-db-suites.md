# Review of the database suite fixes (uncommitted), then fixes

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Read `references/launch/fix-db-suites.md` (the task) and `reports/fix-db-suites-report.md` (claims, not facts). Review the files that report names: `git diff -- <each file>`, plus any untracked file it names. Another worker (the Phase 11 review) is editing access code in this tree: its files are `apps/api/src/modules/software/project-access.ts`, `projects/project-roster.ts`, `delivery/delivery.access.ts`, route files and their tests. They are not part of this review; leave them alone.

## Review
- Each failure: was the classification right (code bug or test bug)? Where code was changed, is the change right for every caller, not only the test?
- Tests: none deleted, skipped or loosened; any seeds go through the real services; no assertion weakened to pass.
- `delivery.usage.ts` and any repository changes: tenancy (every query scoped), and the usage totals still correct.
- Code quality: duplication, a second helper where one exists, dead code, unclear names.
Findings: Blocker, Should fix, Nit, with file:line and a failure scenario.

## Fix
Every Blocker and Should fix, each with a test that fails first. Rerun the three suites (`test:delivery-db`, `test:issues-db`, `test:projects-db`) once each through `eight76 heavy`, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, on the `127.0.0.1:55438` databases they name.

Make no MCP writes, no commits, no Git state changes, no pushes or deploys. Never `.env`, `migrate dev`, `db push` or `reset`. Never delete, skip or loosen a test. Work through the whole task in this run, and write the report before you stop.

Report: `reports/review-db-suites-report.md`. Start with a verdict line, then the findings, the fixes, and the commands with their real results.

End with the 876 report line from your prompt.
