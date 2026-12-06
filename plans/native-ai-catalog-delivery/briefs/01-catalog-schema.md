# Add the catalog schema for model families, harness options and price rules

Issue: PROJ-355 · Plan: Native AI catalog, Phase 1 · Worker: Codex `gpt-6.1-terra` high

## Objective

Add the tables and columns the rest of the plan needs, with one offline migration, and switch every reader of the free-text `AiModel.family` to the new family relation. No sync, seed or UI work in this phase.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`; `node_modules` are linked from the main checkout). Read `plans/native-ai-catalog/decisions/D04-model-families-are-records.md`, `D08-effort-inside-model-names.md`, `D11-list-prices-and-api-equivalent-cost.md` and `D02-server-sync-with-our-own-snapshot.md` first. Database rules: `.agents/rules/database-schema.md`.

## Facts you need (verified 2026-12-06)

- Schema files: `apps/api/prisma/schema/ai-catalog.prisma` (catalog, global, no tenant) and `apps/api/prisma/schema/delivery.prisma` (executions, plans). Timestamps are Unix seconds in `BigInt` columns named `…At`. IDs are opaque strings from `generateId(<prefix>)` (prefix registry: `apps/api/src/platform/ids.ts`; add new prefixes there).
- `AiModel` (line 65) has `family String?` with `@@index([family])`. `AiHarness` (line 124) and `AiHarnessModel` (line 195, `optionDescriptors Json @default("[]")`) exist. `AiCatalogSource` (line 295) has `key`, `name`, `type`, `enabled`, `priority`, `lastSyncAt`, `lastSuccessfulSyncAt`, `metadata`. `AiModelRoutePricing` (line 379) has flat per-million `Decimal(18,8)` rates, `serviceTier`, `effectiveFrom`, `effectiveTo`, `sourceKey`.
- Readers of `AiModel.family` (all must move to `familyKey`):
  - `apps/api/src/modules/ai-catalog/ai-catalog.observation-repository.ts:124` (backfill writes `modelFamily: model.family`)
  - `ai-catalog.service.ts:288`
  - `ai-catalog.repository.ts:166, 226, 234, 530` (list filter, search on family, upsert)
  - `ai-catalog.seed.ts:246` (`family: model.family`)
  - `ai-catalog.resolver.ts:149, 155` (`toResolved` returns `row.family`)
  - `ai-catalog.schemas.ts:28` (`family` query param)
  - `ai-catalog.serializers.ts:46`
  - `sdk/src/resources/delivery.ts:264, 283`
  - `sdk/src/types.ts` `aiModelSchema` (around line 4786, `family` nullable optional)
  - `apps/api/src/modules/delivery/delivery.execution-policy.ts` `familyMatches` (lines 238–264) reads `Execution.modelFamily`, which stays.
  - Grep `\.family\b` and `family:` under `apps/api/src`, `sdk/src`, `mcp/src`, `cli/src` and `src/` to catch the rest.
- Migrations: `apps/api/prisma/migrations/<timestamp>_<name>/migration.sql`. The latest is `20261204010000_*`. Never run `prisma migrate dev`, `db push` or `migrate reset`, and `pnpm db:migrate` refuses on purpose. Generate the SQL offline with `prisma migrate diff --from-migrations apps/api/prisma/migrations --to-schema apps/api/prisma/schema --script` (with the shadow-free flags the installed Prisma 7.9.1 accepts; if it needs a shadow database, write the SQL by hand and compare it to the schema). Then review it.
- `pnpm check:database` (root) runs the schema rule checks, such as `CHECK` constraints for state columns and indexes on foreign keys.

## Requirements

1. **`AiModelFamily`** in `ai-catalog.prisma`, table `projects_ai_model_families`:
   - Fields: `id String @id`, `key String @unique`, `name String`, `developerOrgKey String? @map("developer_org_key")` (relation to `AiOrganization.key`, `onDelete: SetNull`), `parentKey String? @map("parent_key")` (self-relation to `AiModelFamily.key`, `onDelete: SetNull`), `sourceKey String? @map("source_key")`, `createdAt BigInt`, `updatedAt BigInt`.
   - Indexes on `developerOrgKey` and `parentKey`.
   - Model comment: "Model families from models.dev, with parents derived by the sync or set manually (D04)."
2. **`AiModel`:**
   - Replace `family` with `familyKey String? @map("family_key")`, a relation to `AiModelFamily.key` with `onDelete: SetNull`, and `@@index([familyKey])`. Drop the old index.
   - Add `description String?`, `knowledgeCutoff String? @map("knowledge_cutoff")` (upstream `YYYY-MM` or `YYYY-MM-DD` text), `openWeights Boolean? @map("open_weights")` and `lastUpdatedAt BigInt? @map("last_updated_at")`.
   - Migration data step: insert one `AiModelFamily` row per distinct non-null `family` value (`key` = the value, `name` = title case of the value with `-` as spaces, `developerOrgKey` = the developer of any model with that family, `sourceKey` = `'seed'`), then set `family_key = family`, then drop `family`. Use `gen_random_uuid()`-free IDs: build them as `'aifam_' || md5(family)` so the migration is deterministic, and register the `aifam` prefix in the ID registry.
3. **`AiHarness.effortInModelId Boolean @default(false) @map("effort_in_model_id")`** (D08).
4. **`AiHarnessModel.impliedOptions Json @default("{}") @map("implied_options")`** (D08).
5. **`AiCatalogSource`:** add `etag String?`, `contentHash String? @map("content_hash")` (hex SHA-256) and `lastCheckedAt BigInt? @map("last_checked_at")` (the time of the last conditional request, including a 304).
6. **`AiModelRoutePricing`:**
   - Add `pricingRules Json @default("[]") @map("pricing_rules")` and `reasoningPerMillion Decimal? @db.Decimal(18, 8) @map("reasoning_per_million")`.
   - Add a partial unique index in the migration SQL: one open row per `(model_key, route_key, coalesce(service_tier, ''))` where `effective_to is null`. Prisma can't express it, so write it in SQL with a comment and add `// @schema-check-ignore` only if `check:database` complains.
   - Add a `CHECK (service_tier IS NULL OR service_tier IN ('fast','priority','flex','batch'))`.
7. **SDK types:**
   - In `sdk/src/types.ts`, `aiModelSchema` loses `family` and gains `familyKey`, `familyName` (nullable, filled by the serializer from the relation), `description`, `knowledgeCutoff`, `openWeights` and `lastUpdatedAt`.
   - Add `aiModelFamilySchema` (`key`, `name`, `developerOrgKey`, `parentKey`, `sourceKey`) and export the type.
   - In `sdk/src/ai-runtime.ts`, `aiHarnessModelSchema` gains `impliedOptions: z.record(z.string(), z.string()).default({})`.
8. **Readers:**
   - Every reader listed above uses `familyKey`.
   - The `family` list filter in `ai-catalog.schemas.ts` and `ai-catalog.repository.ts` filters by `familyKey`, and also matches models whose family has that key as `parentKey`. One level is enough here; Phase 9 adds the full tree.
   - The serializer includes `familyName` from the joined relation (`include: { familyRecord: { select: { name: true } } }`, or whatever relation name you choose).
   - The observation backfill and the resolver write `Execution.modelFamily = model.familyKey`.
   - The seed (`ai-catalog.seed.ts`) maps the seed's `family` string to `familyKey` and upserts the family row first, through a new `upsertModelFamilyByKey` in `ai-catalog.repository.ts`. Phase 4 rewrites the seed; keep this minimal.
9. **Tests:**
   - Update the existing tests in `apps/api/src/modules/ai-catalog/__tests__/` and `sdk/src/ai-catalog/seed/seed.test.ts` that reference `family`.
   - Add a test that the `family` filter returns models of a child family.
   - Add a test that the serializer outputs `familyKey` and `familyName`.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database and never apply the migration. Don't run `*-db` or `*.integration.test.ts` test configs.
- `pnpm --filter @876/projects-api generate` (Prisma client generation) is allowed; it needs no database.
- Don't touch `cli/**`, `src/**` (web) except type fixes forced by the SDK change, or `sdk/src/ai-catalog/seed/models/**` beyond the `family` rename. Phase 4 deletes those files.
- Pre-launch: no compatibility alias for `family`, no re-exports, no version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Filling families from models.dev (Phase 2), parent derivation (Phase 2), plans (Phase 8), resolver effort stripping (Phase 3).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api generate`
- `pnpm check:database`
- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `pnpm --dir mcp typecheck`
- `pnpm --dir cli typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run apps/api/src/modules/ai-catalog/__tests__ sdk/src/ai-catalog --maxWorkers=1` (run from the package directory if the root config doesn't include them)

## Deliverables

Write `plans/native-ai-catalog/reports/01-catalog-schema.md`: Summary, Changes, Changed files, the full migration SQL, Verification table, Deviations, Known limitations.
