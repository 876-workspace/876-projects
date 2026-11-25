# Launch note for Phase 4

Read `00-shared-rules.md`, then do all of `04-decisions-and-glossary.md` in this folder. Work in `/root/projects/876-projects`.

- DATABASE SAFETY: `apps/api/.env` points at a real remote database and `apps/api/prisma.config.ts` loads it by itself. Before any other command, and in every new shell, run `export PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none`. Never unset or replace these. Allowed Prisma commands: `prisma generate`, `prisma validate`, `prisma format`. Never run `prisma migrate` or `prisma db`, `psql`, a `db:*` script or a `*-db` test suite. Write migration SQL by hand, unrun, and list it in the report.
- Do not commit, push, deploy or touch `/root/projects/876`. Make no MCP calls.
- Run test suites one at a time with `--maxWorkers=1`.
- Write `plans/software-understanding/reports/04-decisions-and-glossary-report.md`: each Brief item done or not done, files changed, exact commands and results.
- First item: in `apps/api/src/modules/delivery/delivery.plan-service.ts` `addBriefNote`, the signed-in `options.actorUserId` must win over `body.authorUserId`, so a person cannot post as someone else. Check `addPhaseNote` in the plans module for the same fault. Add a test for each.
- Work item 5: edit only this repository's guidance sources. Publish nothing.
- Work item 6: write the monorepo seed files as drafts under `plans/software-understanding/seed/876/<target path>`, not in `/root/projects/876`. Write the 876-projects `GLOSSARY.md` in place. Mark uncertain terms for the owner.
- `apps/api` already has about 250 type errors (PROJ-162). Add none.
