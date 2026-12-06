# Add shared AI plans alongside organization-private plans

Issue: PROJ-368 · Plan: Native AI catalog, Phase 8 · Worker: Claude `claude-sonnet-5-5` high on claude2

## Objective

AI subscription plans (Claude Max, ChatGPT Pro, Google AI Ultra and others) become shared reference data that every organization sees, seeded from code with researched, dated values. Organizations can still add private plans. Each plan lists the model families it includes. Subscriptions point at either kind of plan.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, with Phase 1 committed; Phase 2 may be running). Read `D12` in `plans/native-ai-catalog/decisions/` and `.agents/rules/database-schema.md` (tenancy rules, the hybrid global/tenant exemption, migrations).

Phase 2 edits `apps/api/src/modules/ai-catalog/sources/**`, `ai-catalog.merge.ts`, `apps/api/src/scripts/sync-ai-catalog.ts` and the `package.json` scripts. Don't edit them. You add your seed step to `ai-catalog.seed.ts` only.

## Facts you need (verified 2026-12-06)

**`AiPlan` (`apps/api/prisma/schema/delivery.prisma`, around line 952)**

- `tenantId` is required.
- `providerKey` is the seller of access (the same key an `Account` carries), and `modelDeveloperKey` is the model maker when different.
- `key` is a stable slug. `kind` is one of `consumer`, `coding`, `bundled`, `api`, `credits` or `organization`. `status` is one of `draft`, `active`, `renamed` or `retired`.
- `prices` is JSON `[{ amount, currency, period, billing, basis, label }]`. `buckets` is JSON `[{ key, kind, unit, windowMinutes, scope, poolKey, notes }]`.
- Also: `trainsOnInputsByDefault`, `optOutAvailable` and `zeroRetentionAvailable`; `supersedesPlanId`, a self-relation composite on `[tenantId, supersedesPlanId]`; `effectiveFrom`, `effectiveTo`, `sourceUrl`, `checkedAt` and `notes`.
- Constraints: `@@unique([tenantId, providerKey, key])` and `@@unique([tenantId, id])`.

**Related models**

- `AiPlanAlias` (`tenantId`, `planId`, `alias`, `aliasKey`) relates to `AiPlan` on `[tenantId, planId]`, unique `[planId, aliasKey]`.
- `Subscription` (`tenantId`, `accountId`, `planId`, `priceAmount Decimal(18,4)`, `currency`, `period`, …) relates to `AiPlan` on `[tenantId, planId]` with `onDelete: Restrict`. `SubscriptionHistory` keeps revisions.

**API, SDK and web**

- `apps/api/src/modules/delivery/delivery.plan-catalog-controller.ts`, `delivery.plan-catalog-service.ts` and `delivery.plan-catalog-repository.ts` hold the AI plan endpoints. Read them, plus any `delivery.plan-import*.ts` files that touch `AiPlan`. Check which "plan" each file means: delivery work plans also exist.
- SDK: `sdk/src/resources/plan-catalog.ts` (`createAiPlansResource`, wired as `delivery.aiPlans` in `sdk/src/resources/delivery.ts:2027`). Plan schemas are in `sdk/src/types.ts` (grep `aiPlanSchema`).
- Web: grep `aiPlans` and `AiPlan` under `src/` for the plan list and the subscription forms.
- Families: `AiModelFamily` (`key`, `name`, `developerOrgKey`, `parentKey`) from Phase 1. Phase 2 fills families from models.dev: `claude`, `claude-opus`, `claude-sonnet`, `claude-haiku`, `gpt`, `gpt-sol`, `gpt-terra`, `gpt-luna`, `gemini` and others. A plan seed referencing a family that doesn't exist yet must still apply; see requirement 3.

## Requirements

1. **Schema and migration.** Write the migration offline, named after the latest migration.
   - `AiPlan.tenantId` becomes `String?`. Add a comment above the field: `// @schema-check-ignore tenant-not-null: null means a shared plan visible to every organization (D12)`. Use the exact ignore-rule name `pnpm check:database` reports.
   - Uniqueness:
     - keep `@@unique([tenantId, providerKey, key])` for tenant rows;
     - add a partial unique index in SQL, `CREATE UNIQUE INDEX ... ON projects_ai_plans (provider_key, key) WHERE tenant_id IS NULL`;
     - replace `@@unique([tenantId, id])` usage by relations on `id` alone where needed.
   - `supersedesPlanId` relates on `id` alone.
   - `Subscription.plan` relates on `[planId]` → `AiPlan.id`, `onDelete: Restrict`, keeping `@@index([tenantId, planId])`. The service layer (requirement 4) enforces that a subscription's plan is shared or belongs to the same tenant, because the database can no longer.
   - `AiPlanAlias.tenantId` becomes `String?` (null for shared plans' aliases) and relates on `planId` alone. Uniqueness stays `[planId, aliasKey]`.
   - New table `AiPlanModelFamily`, `projects_ai_plan_model_families`:
     - `id`; `planId` (FK `AiPlan.id`, cascade); `familyKey` (plain string, no FK, so a seed can name a family before the sync creates it); `notes String?`; `createdAt`;
     - unique `[planId, familyKey]`, index `familyKey`.
   - **Data step:** for every tenant plan whose `(provider_key, key)` equals a seeded shared plan's, repoint its subscriptions and aliases to the shared plan, then delete it. The shared rows don't exist when the migration runs, so do this in the seed apply (requirement 3), not in SQL, and state that in the migration comment.
2. **Seed file `sdk/src/ai-catalog/seed/plans.ts`.**
   - `SEED_PLANS: SeedPlan[]`, where `SeedPlan` has the `AiPlan` fields minus `tenantId`, `id` and timestamps, plus `families: Array<{ familyKey: string; notes?: string }>` and `aliases: string[]`.
   - Add `SeedPlan` to `sdk/src/ai-catalog/seed/types.ts` with a Zod schema, and validate it in `validateSeedCatalog`.
   - Plans: Claude Pro, Claude Max 5x, Claude Max 20x; ChatGPT Plus, ChatGPT Pro; Google AI Pro, Google AI Ultra; GitHub Copilot Pro, GitHub Copilot Pro+; Cursor Pro, Cursor Ultra; OpenRouter credits (`kind: 'credits'`).
   - For each plan, read the vendor's own pricing page and fill `prices` (monthly and yearly where offered, USD), `buckets` (only limits the vendor states, with `notes` quoting the vendor's words), `families` (families the vendor says are included), `sourceUrl` (the page you read) and `checkedAt` (today).
   - Anything not stated on the vendor's page is `null` or left out, with a `notes` line saying what was not found.
   - Use `curl -sL` or your web tools. Never fill a value from memory. Put the URL and the quoted line for each price in your report.
3. **Seed apply.** In `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts`, add `applySeedPlans()`, called by `syncBootstrapAiCatalog`.
   - Upsert shared plans by `(providerKey, key)` with `tenantId: null`. Replace the plan's family rows and alias rows with the seed's lists.
   - Then run the repoint step from requirement 1, in one transaction per plan. Count `plansCreated`, `plansUpdated`, `tenantPlansMerged` and `subscriptionsRepointed` in the summary.
   - A shared plan removed from the seed gets `status: 'retired'`; it is never deleted, because subscriptions may point at it.
4. **Service and access rules.**
   - Listing returns shared plans plus the caller's tenant plans, each with a `shared: boolean` field and its `families` (`[{ familyKey, familyName | null, notes }]`, with the name joined from `AiModelFamily` when present).
   - Create always makes a tenant plan. Update and retire on a shared plan return `403` `projects/ai-plan-shared` with the message "Shared plans can't be changed. Create a private plan instead."
   - A tenant plan's `key` may equal a shared plan's key; that is the override case for enterprise pricing.
   - Creating or updating a subscription checks that `plan.tenantId` is null or equals the subscription's tenant, else `404` `projects/ai-plan-not-found`.
   - Tenant plans can set `families` through create and update (max 50).
5. **SDK.** Update the AI plan schemas in `sdk/src/types.ts` (`tenantId` nullable, `shared`, `families`) and `sdk/src/resources/plan-catalog.ts`.
6. **Web.**
   - Wherever plans are listed or chosen (grep results), show a "Shared" badge on shared plans and hide their edit and retire actions.
   - Show the included families as a comma-separated list of family names.
   - No new pages; Phase 10 adds the catalog plans page.
7. **Tests:**
   - seed validation: a bad price shape fails;
   - apply: create, update, families replaced, retired on removal;
   - merge: a tenant plan with the same key has its subscriptions and aliases moved, then is deleted;
   - service: list shows shared and own but not another tenant's; update on shared gives 403; a subscription to another tenant's plan gives 404; create a private plan with families;
   - web: badge, and actions hidden for shared plans.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database or apply the migration. Don't run `*-db` or integration test configs.
- Network access only to the vendors' own public pricing pages.
- Don't edit the files Phase 2 owns (listed above), `cli/**` or `mcp/**` (except type fixes forced by the SDK).
- Money in `prices` stays as the existing JSON shape. Don't introduce floats in new columns.
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Subscription value against usage (D13 later). Plan pages in the catalog (Phase 10). Quota readings.

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api generate`, `pnpm check:database`
- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run sdk/src/ai-catalog/seed apps/api/src/modules/delivery/delivery.plan-catalog apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts --maxWorkers=1` (by package)
- The web tests for the files you changed, by path

## Deliverables

Write `plans/native-ai-catalog/reports/08-shared-and-private-plans.md`: Summary, Changes, Changed files, the migration SQL, a table of every seeded plan (prices, families, source URL, the quoted vendor line, and what was left null), Verification table, Deviations, Known limitations.
