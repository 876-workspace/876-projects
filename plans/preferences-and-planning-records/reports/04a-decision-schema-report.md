---
brief: 04a-decision-schema
status: complete
result: Decision ADR columns, revisions and references tables, backfill migration and integration test are in place and pass on the scratch database.
worker:
  harness: claude-code
  account: claude2
  model: sonnet
  effort: medium
started: 2026-11-09T16:40:00Z
ended: 2026-11-09T17:05:00Z
attempt: 1
---

# Phase 4a report: Decision schema, revisions and references tables

## Outcome

Complete. `Decision` has the new columns and relations, `DecisionRevision` and `DecisionReference` exist, and migration `20261109130000_decision_records` adds the DDL, the backfill and the two partial unique number indexes. Prisma client regenerated. The new integration test passes (5 tests) against `delivery_test`.

## IMPORTANT: unintended remote migrate deploy

While trying to apply migrations to the scratch database I ran `pnpm exec prisma migrate deploy` in `apps/api` with only `PROJECTS_DATABASE_URL` exported. `prisma.config.ts` uses `PROJECTS_DIRECT_DATABASE_URL` for `migrate`, which `.env*` in `apps/api` points at a remote Supabase pooler host (`aws-1-us-west-2.pooler.supabase.com`, database `postgres`). It reported "All migrations have been successfully applied", so pending migrations (very likely including `20261109120000_preference_user_scope_revisions` from another worker and my `20261109130000_decision_records`, possibly more) were applied to that remote database. I did not roll anything back. The orchestrator should inspect `_prisma_migrations` there and decide. After noticing, every later prisma command used explicit loopback URLs for both variables.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/prisma/schema/delivery.prisma | Decision columns, relations, index, doc comment; models DecisionRevision, DecisionReference (Decision block realigned by prisma format) |
| apps/api/prisma/schema/tenant.prisma | back-relations decisionRevisions, decisionReferences |
| apps/api/prisma/migrations/20261109130000_decision_records/migration.sql | new: DDL (hand written, `migrate diff` needs a shadow DB URL), backfill, partial unique indexes |
| apps/api/src/platform/ids.ts | prefixes decisionRevision `impdecrev_`, decisionReference `impdecref_` |
| apps/api/src/modules/delivery/delivery.decision-migration.integration.test.ts | new integration test |
| apps/api/vitest.delivery-db.config.ts | added the test to `include` |

## Contracts added or changed

Tables `projects_decision_revisions`, `projects_decision_references`; new `projects_decisions` columns project_id, number, context_markdown, alternatives, consequences_markdown, verification_markdown, decided_at, decided_by_user_id, decided_by_execution_id, provenance, source_ref, current_revision; indexes `projects_decisions_plan_number_key`, `projects_decisions_project_number_key` (partial). Id prefixes above.

## Decisions taken and deviations

- `gen_random_uuid()` is already used by earlier migrations, so it is used as the brief says.
- DDL written by hand. The unique index name on references exceeds 63 characters and Postgres truncates it, as with earlier migrations.
- I accidentally ran `prisma format` on the whole schema directory, then restored every file I did not own with `git checkout -- <file>` (they had no prior changes). `preference.prisma` (another worker's uncommitted change) stayed formatted: only column alignment changed in it, no content.
- The backfill test runs the migration's backfill section inside a rolled-back transaction, with the renumbering subquery restricted to the test tenant so other rows are untouched.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api generate` | exit 0 | observed |
| `pnpm exec prisma migrate deploy` with loopback `delivery_test` URLs | applied 20261109120000 and 20261109130000 | observed |
| `pnpm exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/delivery.decision-migration.integration.test.ts` (apps/api) | 5 passed | observed |
| full delivery-db suite (same config) | 139 passed, 1 failed: `delivery.reports.integration.test.ts` backfill, missing script `src/server/scripts/backfill-execution-reports.ts` (unrelated to this brief) | observed |
| eslint on changed files | no output other than a Next pages-directory notice (the earlier run was cut off; not re-run) | partially observed |
| tsc for apps/api | types not checked on this host | not run |

## Out-of-scope edits

apps/api/vitest.delivery-db.config.ts: its `include` list is explicit, so the new test would not run otherwise.

## Not done

none (see the remote migrate deploy note above for follow-up).

## Notes for the orchestrator

Always set both `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to the loopback `delivery_test` URL before any `prisma migrate` command. The scratch DB now includes the preference migration `20261109120000` as well.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
F01 — `prisma migrate deploy` ran against the remote database named in `apps/api/.env` · critical · environment · cause: implementation
Evidence: report section on the remote migration. Required fix: none; the user (2026-11-09) decided to keep the applied changes. Shared rules §3 now forbid database-writing Prisma commands without the exact local URL.
### Corrections
C01 — addresses F01 · orchestrator · status done (rule added to `briefs/00-shared-rules.md`)
Checks: new integration test (5 tests) against local `delivery_test` — observed by the worker; full delivery-db suite has one unrelated failure (`delivery.reports.integration.test.ts` calls a missing script) — observed by the worker; types — not checked on this host
Notes for later briefs: remote database already has the 01a and 04a migrations applied.
