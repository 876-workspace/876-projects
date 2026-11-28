# Launch note: database phase 4

Read `plan.md`, `briefs/00-shared-rules.md` and `briefs/04-types-and-constraints.md` in this folder, `reports/01-rules-ids-and-guard-report.md` (the checker and its baseline) and `reports/03-tenant-keys-and-indexes-report.md` (what phase 3 left). Then do all of Brief 04 plus the three items below. Work in `/root/projects/876-projects`, branch `feature/software-understanding`. No other worker edits this tree's schema.

## Also in this phase
1. **The 158-line old drift** (phase 3 report, "Phase 4" notes). Write one cleanup migration so `prisma migrate diff --from-migrations ... --to-schema ...` is empty: the 23 index renames, 5 constraint renames, 11 tenant foreign-key re-creations and 3 index drops it lists.
2. **`WorkflowState` duplicate unique.** Drop the older `@@unique([id, tenantId])`; keep `@@unique([tenantId, id])`. Repoint any relation or upsert that names the old one.
3. **PROJ-170.** `test:releases-db` (`release-notes.integration.test.ts`) inserts a `projects_verifications` row with `subject_type = 'release'`, which `projects_verifications_subject_type_check` rejects (allowed: run, statement, example, repository). Decide from the code which is right: either release verifications are real (then `release` joins the owning Zod enum, and the CHECK constraint is generated from it, as Brief 04 item 2 requires), or the test is wrong (then fix the test through the real service). Name the reason in the report.

## Rules
- Make no MCP writes other than your own session and report, no commits, no Git state changes, no pushes or deploys. If 876 refuses something, keep working; it is never a reason to stop, ask or wait.
- DATABASES, local only. In every shell, before anything else: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`. Never unset them, never use `.env` values, never connect to a host other than 127.0.0.1. Run `prisma migrate deploy` only after printing the host and confirming it is 127.0.0.1. Never `migrate dev`, `db push` or `reset`. Never stop or remove a container.
- Never edit a migration that is already committed. Every change is a new migration.
- `projects_rehearsal` on port 55444 is the live dump of 24 November. Copy it first (`docker exec knowledge-fix-pg createdb -U postgres -T projects_rehearsal projects_rehearsal_db4`), apply the new migrations there, and list every violation with its fix: existing rows must pass every new CHECK and NOT NULL. Drop the copy when done.
- Work item by item (Brief 04 items 1 to 7, then the three above). Finish one item's migration, schema and tests before starting the next, so a stop leaves whole items done. Update `reports/04-types-and-constraints-report.md` after each item: what is done, the files, the commands with their real results, and what is left.
- Checks:
  - `pnpm check:database` (the baseline must shrink, never grow) and `prisma validate`.
  - The database suites one at a time, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, on the `127.0.0.1:55438` databases their configs name.
  - `apps/api` typecheck with `NODE_OPTIONS=--max-old-space-size=6144`: 249 older errors at `7a65d402`; add none.
  - Every heavy command goes through `eight76 heavy`. Never delete, skip or loosen a test.

Work through the whole task in this run and write the report before you stop. End with the 876 report line from your prompt.
