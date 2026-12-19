# Documentation stack repairs

Fix the defects found reviewing the documentation publications stack (PROJ-408, PRs #429–#451 on 876-workspace/876-projects) before it merges.

## Where

`/root/rel-projects-duet` on powerhouse, branch `review/docs-stack`: `origin/docs/core-invoice-crm-work-references` (top of the stack) with `origin/main` merged in. Prisma client is generated (`PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/x pnpm --dir apps/api run generate`). Do not touch other checkouts. Do not commit; the orchestrator does.

## Defects

From `apps/api`, `npx vitest run src/modules/docs src/modules/software` fails 4 tests that pass or do not exist on main:

1. **Migration kind mapping (real defect).** `src/modules/docs/__tests__/docs.publications.migration.test.ts` › "maps unit kinds to the same sets as DOCS_SETS": the kinds block in `prisma/migrations/20261219150000_docs_publications/migration.sql` maps 28 unit kinds but `DOCS_SETS` defines 29. Find the missing kind, add it to the migration's mapping so every existing page gets a publication before `publication_id` is set NOT NULL. These migrations have not run anywhere yet, so edit the migration file in place.
2. `docs.gaps.test.ts` › "keeps backfill queue order invariant…": `prisma.softwareEntity.groupBy is not a function` — the test's Prisma mock lacks `groupBy` the stack's code now calls. Add it to the mock with realistic data.
3. `docs.known.test.ts` › two "context integration" tests: `Cannot read properties of undefined (reading 'findMany')` — a model the stack now queries is missing from the mock. Add it.

Do not weaken assertions. Also fix the one new MCP type error the stack adds over main (`cd mcp && npx tsc --noEmit -p .`: main has 113 errors, the stack 114; likely `src/docs-unit-tools.ts` 'unit' is of type 'unknown').

## Checks

Run `npx vitest run src/modules/docs src/modules/software` in `apps/api` (target: only failures that also fail on main — 85 there), `npx tsc --noEmit -p .` in `apps/api` (0 errors) and in `mcp` (113 or fewer). Report exact counts.

## Report

Final report with files changed, the missing kind, and check output.
