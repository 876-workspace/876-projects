# Phase 1 report: Rules, UUIDv7 IDs, a migration guard and a schema check

Status: final, completed. Nothing committed; no database connected; no agent tools built.

## What changed

| Path | Change |
|---|---|
| `.agents/rules/database-schema.md` | Copy of the monorepo rule. Changed only: the evidence pointer (adds PROJ-139 and the baseline), the ID generator location (`uuidv7Hex` in the SDK id module, existing IDs keep their value), time (Projects keeps Unix seconds as `BigInt`; `DateTime` rule applies to non-Unix-seconds columns) and migration commands (`pnpm db:deploy`; `pnpm db:migrate` refuses). |
| `.agents/rules/code/index.md` | New row routing Prisma model, column, index, constraint, relation, ID generator and migration work to the rule. |
| `sdk/src/shared/core/lib/id/index.ts` | Ported `uuidv7Hex` (monotonic UUIDv7, no new dependency) from the monorepo; `createPrefixedId` now uses it. Prefix maps unchanged. |
| `apps/api/src/platform/ids.ts` | `generateId` calls `uuidv7Hex` (imported from `@876/projects/shared/core/lib/id/index`); `node:crypto` import removed. Prefixes unchanged. |
| `sdk/src/richdoc/ids.ts` | `createRichDocBlockId` calls `uuidv7Hex`; still `blk_` + 32 hex. |
| `apps/api/package.json` | `db:migrate` is now `node ../../scripts/guard-migrate.mjs`. |
| `scripts/guard-migrate.mjs` | New. Copy of the #979 guard. Refuses to run `prisma migrate dev`; the message names the offline `prisma migrate diff` step and `pnpm ... db:deploy`. The same opt-in as #979 (`ALLOW_MIGRATE_DEV=1`, disposable scratch database only) is kept and named in the message. |
| `scripts/check-database-schema.mjs` | New schema check (rules below). Reads schema files, `PROJECTS_SCHEMA_EXTENSIONS_DIR` (or `--extensions-dir`) and migration SQL. No database. |
| `scripts/database-schema-baseline.json` | Generated baseline (`pnpm check:database --update-baseline`), split into `schema` and `extensions`. |
| `package.json` | New `check:database`; `typecheck:all` runs it first. |
| Tests | `sdk/src/shared/core/lib/id/index.test.ts`, `apps/api/src/platform/ids.test.ts`, one added case in `sdk/src/richdoc/ids.test.ts`, `scripts/check-database-schema.test.mjs`. |

Left random on purpose (not touched): secrets, tokens, temporary file names.

## The check

Rules: `tenant-column`, `tenant-unique`, `cross-tenant-fk`, `fk-index`, `timestamptz`, `float`, `integer-at`, `state-check`. A model is tenant-owned when it has `tenantId`/`organizationId` or a relation to a tenant-owned model; `Tenant` is the root. `tenant-unique` applies only to models another model references. `state-check` looks for a CHECK naming the table and column in migration SQL (it does not follow table or column renames, so a renamed table would show as a violation).

A violation not in the baseline fails. A baseline entry that no longer applies also fails, so the baseline only shrinks; fix violations, then run `pnpm check:database --update-baseline`. Extension baseline entries are only judged when an extension directory is read.

Baseline at creation, 656 violations: tenant-column 10, tenant-unique 58, cross-tenant-fk 249, fk-index 205, timestamptz 5, float 3, integer-at 1, state-check 125. The plan's database counts were 237 single-column links, 206 unindexed keys, 5 `Float` columns and 144 state columns; the difference comes from the check reading the Prisma schema rather than the live database (for example, composite relations written in the schema, or columns that exist only in extension packages).

## Verification (real results)

| Command | Result |
|---|---|
| `node --test scripts/check-database-schema.test.mjs` | 12 passed, 0 failed (one failing and one passing fixture per rule, baseline allow/new/stale, CLI exit codes, repository schema against the committed baseline). |
| `pnpm check:database` | passed: "ok (656 known violations in the baseline)". |
| `pnpm check:instructions` | passed: 57 rule files, 7 indexes. |
| `vitest run --config vitest.shared.config.ts src/shared/core/lib/id` (sdk) | 5 passed. |
| `vitest run src/richdoc/ids.test.ts` (sdk) | 20 passed. |
| `vitest run src/platform/ids.test.ts` (apps/api) | 3 passed (every prefix keeps its shape, version nibble 7, strict order over 1,000 IDs). |
| `pnpm --filter @876/projects-api typecheck` | NOT RUN to completion. `scripts/heavy.mjs` queued it (1121 MB available, 2560 MB required) until my timeout; a direct `tsc --noEmit` with a 3 GB heap ran out of memory (exit 134, not a type error). Substitute: a temporary scoped tsconfig covering the changed API and SDK id files plus their tests, `tsc --noEmit`, exit 0 (the file was deleted afterward). The orchestrator should run the full typecheck. |
| `node scripts/guard-migrate.mjs` | exits 1 with the diff and deploy steps. |

## Notes for the orchestrator

- `scripts/guard-migrate.mjs` and its call in `apps/api/package.json` are outside the literal Touches list; the brief says to copy the #979 guard, which is a script, so I added it at the root `scripts/` as in the monorepo.
- No CI workflow runs the new check on its own; it runs through `pnpm check:database` and `typecheck:all`. Adding a workflow step was outside Touches.
- Temporary files removed: `/tmp` probe baseline and typecheck log, scoped tsconfig. No processes left running.
