# Review: database phase 4 (types, states and required columns)

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Review the whole uncommitted database-phase-4 diff: `git diff` plus the untracked migrations `apps/api/prisma/migrations/20261128*`, `apps/api/src/db/state-checks.ts`, `apps/api/src/db/__tests__/state-checks.integration.test.ts`, `apps/api/src/scripts/state-check-sql.ts` and `apps/api/src/platform/rich-content.ts`. Read `plans/projects-database-foundations/briefs/04-types-and-constraints.md` and `briefs/04-launch.md` (the task) and `reports/04-types-and-constraints-report.md` (claims, not facts). Nobody has reviewed this code yet.

## Review
1. **Migrations.** Each one is safe on the live data: no data loss, every rename keeps data, every new CHECK and NOT NULL passes existing rows. Rehearse them on a copy of `projects_rehearsal` (port 55444): `docker exec knowledge-fix-pg createdb -U postgres -T projects_rehearsal projects_rehearsal_r4`, `prisma migrate deploy` there, then drop the copy. `prisma migrate diff --from-migrations … --to-schema …` must be empty.
2. **State checks.** Every CHECK comes from the owning Zod enum, not a copied list; the 25 `@schema-check-ignore state-check` columns are really open. A value the code writes today must never be rejected (search the writers of each changed column).
3. **Renames and types.** Every raw SQL, `$queryRaw` and test that names a renamed column or a changed type is updated. BigInt seconds are never mixed with milliseconds.
4. **Tenancy.** No tenant key weakened, no unique or foreign key that drops `tenant_id`.
5. **Tests.** None deleted, skipped or loosened; changed assertions are justified.
6. **Code quality and scope.** No duplicate helpers, no dead code, nothing beyond Brief 04 and the three launch items.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first where one can. Never edit a committed migration; new migrations only. Then run `pnpm check:database`, `prisma validate`, the database suites the phase touched one at a time (`--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, on the 127.0.0.1:55438 databases their configs name), and the `apps/api` typecheck (`NODE_OPTIONS=--max-old-space-size=6144`; 249 older errors at `7a65d402`, add none). Every heavy command goes through `eight76 heavy`.

DATABASES, local only. In every shell first: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`. Never use `.env` values or a host other than 127.0.0.1. Never `migrate dev`, `db push` or `reset`. Never stop or remove a container. You are the only schema worker.

Make no commits, pushes or Git state changes. No MCP writes other than your own session and report. Never delete, skip or loosen a test. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/projects-database-foundations/reports/review-04-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
