# Launch note for Phase 5

Read `00-shared-rules.md`, then do all of `05-one-brief.md` in this folder. Work in `/root/projects/876-projects`.

- DATABASE SAFETY: `apps/api/.env` points at a real remote database and `apps/api/prisma.config.ts` loads it by itself. Before any other command, and in every new shell, run `export PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none`. Never unset or replace these. Allowed Prisma commands: `prisma generate`, `prisma validate`, `prisma format`. Never run `prisma migrate` or `prisma db`, `psql`, a `db:*` script or a `*-db` test suite. Write migration SQL by hand, unrun, and list it in the report.
- Do not commit, push, deploy or touch `/root/projects/876`. Make no MCP calls.
- Run test suites one at a time with `--maxWorkers=1`.
- Write `plans/software-understanding/reports/05-one-brief-report.md`: each Brief item done or not done, files changed, exact commands and results.
