# Review and fix Phase 4

- DATABASE SAFETY: `apps/api/.env` points at a real remote database and `apps/api/prisma.config.ts` loads it by itself. Before any other command, and in every new shell, run `export PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none`. Never unset or replace these. Allowed Prisma commands: `prisma generate`, `prisma validate`, `prisma format`. Never run `prisma migrate` or `prisma db`, `psql`, a `db:*` script or a `*-db` test suite. Write migration SQL by hand, unrun, and list it in the report.
- Work in `/root/projects/876-projects`. Review the uncommitted diff, then fix what you find. Do not commit, push, stash, reset, deploy, make MCP calls or touch `/root/projects/876`.

## Must fix
1. `delivery.worker-authorization.ts`: `POST /knowledge-sources/sync` returns true for any orchestrator with `software.manage`, with no project check. Require the request's repository, `project` and `splitFrom` to belong to `grant.projectId`, as `PUT /knowledge-sources` does. Read `knowledgeSyncInputSchema` for every field that selects a record, repository or project, including file paths, front matter `project` and `id`, and glossary-map entries. A worker must not create, edit, retire, mark missing or move another project's or a shared record through any of them.
2. `PATCH /knowledge-sources/:id`: also require the target repository (and project, if present) to belong to `grant.projectId`.
3. Trace `glossaryActor` and `canWriteProject` for service keys, people and workers. Every project chosen by `syncKnowledgeSources` and `rebindSource`, including `fallbackProjectId` and shared (null) scope, must be checked for write access before any write. Moving a source must check write access to the old and the new project.
4. Confirm an agent-supplied `parsed` document or forged front matter `id` cannot take over an existing person-owned Decision or term, and that a partial file list cannot mark unrelated sources missing.

## Review
Tenancy, private projects, deleted or weakened tests, XSS in glossary and Markdown rendering, unbounded queries.

## Prove
Route tests for each case above: other-project worker, other organization, private project, service key with Team enforcement on, forged id, partial list. Each must fail without its fix. Run the suites for `glossary`, `software`, `delivery`, `plans` and `docs` one folder at a time with `--maxWorkers=1`; each folder may take several minutes, so do not stop early.

Write `plans/software-understanding/reports/fix-phase4-review-report.md`: findings with file and line, fixes, tests, exact commands and results, anything not done.
