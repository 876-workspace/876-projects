# Launch note: database phase 3

Read `plan.md`, `briefs/00-shared-rules.md` and `briefs/03-tenant-keys-and-indexes.md` in this folder, and `reports/01-rules-ids-and-guard-report.md` for the checker and its baseline. Then do all of Brief 03. Work in `/root/projects/876-projects`, branch `feature/software-understanding`. No other worker is running.

- Make no MCP calls, no commits, no Git state changes, no pushes or deploys.
- DATABASES, local only. In every shell, before anything else: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`. Never unset them, never use `.env` values, never connect to a host other than 127.0.0.1. `prisma migrate deploy` only after printing the host and confirming 127.0.0.1. Never `migrate dev`, `db push` or `reset`. Never stop or remove a container.
- `projects_rehearsal` on port 55444 is the live dump of 24 November. Copy it first (`docker exec knowledge-fix-pg createdb -U postgres -T projects_rehearsal projects_rehearsal_db3`) and validate the new constraints there; list every violation with a fix. The `*-db` suites need `127.0.0.1:55438`; use only the databases their config names.
- Work subject by subject in the order of Work item 5 (issues; plans and delivery; docs and software; releases and code; people; the rest). Finish one subject's migration, schema and tests before the next, so a stop leaves whole subjects done.
- Update `reports/03-tenant-keys-and-indexes-report.md` after each subject: what is done, files, commands and real results, what is left.
- Checks: `pnpm check:database`, `prisma validate`, the database suites one at a time with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. `apps/api` typecheck with `NODE_OPTIONS=--max-old-space-size=6144`: 245 older errors, add none. Never delete, skip or loosen a test. One heavy check at a time; the host has 7 GB.
