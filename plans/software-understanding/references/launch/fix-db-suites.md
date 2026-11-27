# Database suites pass on a clean database (PROJ-171, PROJ-172)

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Read `briefs/00-shared-rules.md` and Issues PROJ-171 and PROJ-172 (`projects_read` resource `issue`). The Issues list each failure.

- **PROJ-172** (`test:delivery-db`, 8 failures): model guidance (2), publication refresh (1), reports (3: the import of `src/server/scripts/backfill-execution-reports.ts`, which does not exist), `binds a child once under its parent`, and `delivery.usage.ts` passing `cacheWriteTokens` to `executionUsage.upsert`.
- **PROJ-171** (`test:issues-db` 19 `work-item-type-not-found`; `test:projects-db` three files with no seeded workflow state, the Linear import goals test, and `tenants.ensure(org)` called without `{ onboarding: true }`).

For each failure, find out whether the code or the test is wrong. Fix the code when the code is wrong; when a test expects records that nobody creates, add the seed to the test's own setup through the real service. Never delete, skip or loosen a test. Record what each one was.

Another worker is reviewing Phase 11 in this tree and may edit access code (`apps/api/src/modules/software/project-access.ts`, `projects/project-roster.ts`, `delivery/delivery.access.ts`, route files). Do not edit those files; if a failure needs a change there, name it in the report.

Make no MCP writes, no commits, no Git state changes, no pushes or deploys. Use only the suite databases on `127.0.0.1:55438` that each `vitest.*-db.config.ts` names; never `.env`; never `migrate dev`, `db push` or `reset`. Run each suite once through `eight76 heavy`, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, before and after.

Work through the whole task in this run and write the report before you stop. Report: `reports/fix-db-suites-report.md`: each failure, its cause, the fix (file:line), and the suites before and after, with their real results.

End with the 876 report line from your prompt.
