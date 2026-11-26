# Finish note: database phase 3

Read `briefs/03-launch.md` and obey every rule in it. Then read `reports/03-tenant-keys-and-indexes-report.md` and `reports/03-continuation-note.md`. All six subject migrations, the schema, the code changes and `apps/api/src/db/__tests__/tenant-keys.integration.test.ts` are already in the working tree. Two earlier sessions stopped (quota, then a host restart) before finishing. Do not redo work that is there; finish it.

The two test containers were restarted at 18:50 UTC on 26 November. Never stop or remove them. Another worker (Phase 8, no schema changes) is editing `src/`, `apps/api/src/modules/{software,docs,knowledge,notifications}` and `sdk/` in the same tree. Leave its files alone, and expect their changes in `git status`.

1. Review `apps/api/prisma/migrations/20261126070000_tenant_keys_one_to_one/migration.sql`: what it does, why, and whether it is correct. Apply it to `projects_rehearsal_db3` if it has not been applied yet.
2. Prove that the migrations match the schema: `prisma migrate diff --from-migrations … --to-schema … --shadow-database-url <a scratch copy on 127.0.0.1:55444>` must print an empty script.
3. Run the checks in `03-launch.md` one at a time: `pnpm check:database`, `prisma validate`, the tenant-keys test, the six `*-db` suites (`--maxWorkers=1`), and the `apps/api` typecheck (248 known errors; add none). Use `eight76 heavy` for each heavy check. Fix only what this phase broke. For a failure, show that it also happens on a pristine copy of the head database before you call it pre-existing.
4. Finish `reports/03-tenant-keys-and-indexes-report.md`: describe migration 07 in the subjects table, give the final suite table (suite → pass/fail counts, observed), and list what is left (the `WorkflowState` duplicate unique index and any other item for phase 4). Delete `apps/api/vitest.tmp-head.config.ts` if it was only scratch, and say so.

End with the 876 report line from your prompt.
