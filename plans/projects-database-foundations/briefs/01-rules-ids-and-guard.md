# Phase 1: Rules, UUIDv7 IDs, a migration guard and a schema check

## Goal
Every new Projects table and ID follows the #979 rules, and a command fails when one does not.

## Binding decisions
"Projects keeps Unix seconds as BigInt." "Existing IDs stay."

## Touches
`.agents/rules/database-schema.md`, `.agents/rules/code/index.md`, `apps/api/src/platform/ids.ts`, `sdk/src/shared/core/lib/id/index.ts`, `sdk/src/richdoc/ids.ts`, `apps/api/package.json`, root `package.json`, `scripts/check-database-schema.mjs` and its test.

## Work
1. Copy the monorepo rule; change only what differs: Unix seconds BigInt, migration command names. Add its row to the code rule index.
2. Reuse the UUIDv7 generator from the monorepo's `createPrefixedId`. Port it into `sdk/src/shared/core/lib/id` (no new dependency) and make the other two sites call it. Keep prefixes and the 32-hex shape. Leave secrets and temporary file names random.
3. Make `db:migrate` refuse to run, with a message naming the offline diff and deploy steps. Copy the guard #979 used.
4. `check-database-schema.mjs` parses `apps/api/prisma/schema/*.prisma` and extension schemas and reports: tenant-owned model without `tenantId` or `@@unique([tenantId, id])`; single-column relation between two tenant models; relation without a leading index; `DateTime` without Timestamptz; `Float`; integer `…At`; model with `kind`, `status`, `state`, `role` or `visibility` and no CHECK in migrations. Existing violations go in a generated baseline file; new ones fail.
5. Wire it as `pnpm check:database` and into the existing checks.

## Verification
Unit tests: ID shape, monotonic order within one process, no prefix change; one fixture per check rule, failing and passing. `pnpm check:database`, `pnpm check:instructions`, `pnpm --filter @876/projects-api typecheck`.

## Report
`reports/01-rules-ids-and-guard-report.md`
