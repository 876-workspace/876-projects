# Fix: unit tests broken by database phase 3 (commit 3464c730)

Database phase 3 changed application code to use the new tenant-keyed relations but never ran the unit tests. These now fail in `apps/api/src/modules/delivery`: `delivery.development-policy-rules.test.ts` (2), `delivery.plan-reconcile.test.ts` (11), `delivery.verification-evidence.test.ts` (1) and `delivery.status-cascade.test.ts` (5). The cause reported so far: `delivery.policy-repository.ts` now calls `findFirst` where the tests mock `findUnique`, and `delivery.policy-service.ts` changed `updatePolicy` to `(tenantId, projectId, …)`.

Work in `/root/projects/876-projects`, branch `feature/software-understanding`.

1. Run `git show 3464c730 --stat` and read its non-schema code changes.
2. Run the API unit tests: `cd apps/api && npx vitest run src --maxWorkers=1 --exclude '**/*.integration.test.ts'`, through `eight76 heavy`, with `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID` and the local database variables below. Then run the same tests at `3464c730^`, in a temporary worktree (`git worktree add /tmp/db3-base 3464c730^` with `pnpm install --offline`; remove it afterwards). Together these give the list of failures 3464c730 caused.
3. Fix each one. Prefer the code that is right for the tenant-keyed schema; when only a mock is out of date, update the mock to the real call. Keep every assertion's intent. Never delete, skip or loosen a test.
4. Do not edit `apps/api/prisma/`, `apps/api/src/modules/{software,docs,knowledge,behaviour,teams,projects}`, `src/` or `sdk/`. Two other workers (Phase 8 and Phase 11) are editing those paths in this tree; leave their files alone. If a failure needs a change there, name it in the report instead.
5. Make no MCP calls, no commits, no Git state changes beyond the temporary worktree, no pushes or deploys. Databases only: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`; never `.env`; never `migrate`, `db push` or `reset`. One heavy command at a time; the host has 7 GB.

Report: `reports/03-fix-units-report.md`: the failures at 3464c730 and at its parent, each fix with file:line, and the final unit run, all with real results.

End with the 876 report line from your prompt.
