# Phase 8: Add shared AI plans alongside organization-private plans

- **Brief:** `08-shared-and-private-plans` (`impbrf_01a2491dd89d772f9f2015f7fddf5f53`)
- **Issue:** `PROJ-368`
- **Execution:** `agex_01a2492a064a71c0b160bd0882047f11`
- **Date:** 2026-12-06
- **Branch / Worktree:** `feat/native-ai-catalog` in `/root/wt/native-ai-catalog`

## Summary

Implemented shared AI subscription plans (`tenantId = null`) alongside organization-private plans, added plan-to-model-family links (`AiPlanModelFamily`), researched and seeded 12 vendor plans with dated values and quoted limits from official vendor pricing pages (`sdk/src/ai-catalog/seed/plans.ts`), wired idempotent seed upsert/merge/retirement into `applySeedPlans()` in `ai-catalog.seed.ts`, enforced shared-plan read-only and cross-tenant subscription access rules in the Delivery API and SDK, and added a reusable web presentation component (`AiPlanRow`) for shared badges, family summaries, and hidden mutation actions.

No database was connected to and no migration was applied (`PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` were set to `postgresql://invalid:invalid@127.0.0.1:9/none` for every command). No Phase 2 files (`sources/**`, `ai-catalog.merge.ts`, `sync-ai-catalog.ts`, `package.json`) were modified.

## Changes

1. **Schema & offline migration (D12)**
   - Made `AiPlan.tenantId` and `AiPlanAlias.tenantId` nullable (`String?`) with inline `@schema-check-ignore` directives using the exact rule names enforced by `scripts/check-database-schema.mjs` (`tenant-nullable`, `tenant-unique`, `tenant-column`, `cross-tenant-fk`).
   - Replaced composite `(tenant_id, id)` FKs on `AiPlan.supersedes`, `AiPlanAlias.plan`, and `Subscription.plan` with `id`-only foreign keys (`Subscription.plan` retains `onDelete: Restrict` and `@@index([tenantId, planId])`, plus a leading `@@index([planId])` for FK integrity and merge repointing).
   - Kept `@@unique([tenantId, providerKey, key])` for tenant rows and added partial unique index `projects_ai_plans_shared_provider_key_key_key` on `(provider_key, key) WHERE tenant_id IS NULL`.
   - Added `AiPlanModelFamily` (`projects_ai_plan_model_families`) with `id`, `planId` (FK `AiPlan.id`, cascade), `familyKey` (plain string with no FK so plan seeds apply before catalog sync creates `AiModelFamily` rows), `notes`, `createdAt`, `@@unique([planId, familyKey])`, and `@@index([familyKey])`. Registered `aiPlanModelFamily: 'aiplfm_'` in `apps/api/src/platform/ids.ts`.
   - Documented in the migration SQL header that the tenant-plan repoint/merge data step runs in `applySeedPlans()` during `pnpm ai-catalog:seed` because shared plan rows do not yet exist when the migration executes.

2. **Seed dataset & validation**
   - Added `seedPlanFamilySchema`, `seedPlanSchema`, `SeedPlan`, and `SeedPlanInput` to `sdk/src/ai-catalog/seed/types.ts`, reusing `planPriceSchema`, `planBucketSchema`, `aiPlanKindSchema`, `aiPlanStatusSchema`, and `planKeySchema`.
   - Added `SEED_PLANS` (12 plans, checked 2026-12-06) in `sdk/src/ai-catalog/seed/plans.ts`.
   - Exported `SEED_PLANS` and added `plans` validation (including `(providerKey, key)` uniqueness) to `validateSeedCatalog()` in `sdk/src/ai-catalog/seed/index.ts`.

3. **Seed apply & tenant-plan merge**
   - Added `applySeedPlans()` to `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts` and invoked it from `syncBootstrapAiCatalog()`.
   - Upserts each shared plan (`tenantId: null`) by `(providerKey, key)` in one transaction per plan (serialized with `pg_advisory_xact_lock(789, 2)` on Postgres), replaces `AiPlanModelFamily` and `AiPlanAlias` rows with the seed's lists, then merges any matching tenant plans (`tenantId IS NOT NULL`) by repointing their `Subscription` rows and `supersedesPlanId` links, moving non-conflicting aliases to the shared plan (`tenantId: null`), and deleting the merged tenant plan.
   - Tracks `plansCreated`, `plansUpdated`, `tenantPlansMerged`, and `subscriptionsRepointed` in `AiCatalogSeedSummary`.
   - Shared plans removed from the seed are updated to `status: 'retired'` (stamping `effectiveTo` when null) and are never deleted.

4. **Delivery API, access rules & SDK**
   - Added `projects/ai-plan-shared` (`403`, `"Shared plans can't be changed. Create a private plan instead."`) to `apps/api/src/http/errors.ts`.
   - Updated `listPlans` and `retrievePlan` to return shared (`tenantId: null`) plus caller-tenant plans, joining `AiModelFamily.name` onto each plan's `families` array (`familyName: string | null`) and serializing `tenantId` and `shared: boolean`.
   - Kept `POST /delivery/ai-plans` and `POST /delivery/ai-plans/import` creating/updating tenant plans only (allowing a tenant plan to share `(providerKey, key)` with a shared plan as an enterprise override) and added `families` replacement (max 50, unique keys).
   - Added `PATCH /delivery/ai-plans/:planId` (`updateAiPlan`) and `POST /delivery/ai-plans/:planId/retire` (`retireAiPlan`): both return `403 projects/ai-plan-shared` on shared plans and `404 projects/ai-plan-not-found` on missing or other-tenant plans.
   - Updated `delivery.subscriptions-repository.ts` `planExists` to permit `tenantId = caller` or `tenantId = null`, returning `404 projects/ai-plan-not-found` for another tenant's private plan on both create and update.
   - Updated `sdk/src/plan-catalog.ts` (`aiPlanFamilySchema`, `aiPlanFamilyInputSchema`, `aiPlanSchema`, `upsertAiPlanInputSchema`, `updateAiPlanInputSchema`) and `sdk/src/resources/plan-catalog.ts` (`update`, `retire`).

5. **Web presentation**
   - Grepped `src/` for `aiPlans`, `AiPlan`, `ai-plans`, and `plan-catalog`: no existing web page or subscription form lists or selects `AiPlan` records yet (Phase 10 adds `/runs/ai-catalog/plans`).
   - Added reusable `AiPlanRow` and `formatPlanFamilies` in `src/features/delivery/components/ai-plan-row.tsx` (with unit tests in `ai-plan-row.test.tsx`) rendering the `"Shared"` badge, comma-separated family names, and hiding Edit/Retire actions on shared plans without creating any new page.

## Changed files

- `apps/api/prisma/schema/delivery.prisma`
- `apps/api/prisma/migrations/20261206020000_shared_and_private_ai_plans/migration.sql` (new)
- `apps/api/src/platform/ids.ts`
- `apps/api/src/http/errors.ts`
- `apps/api/src/modules/delivery/delivery.plan-catalog-repository.ts`
- `apps/api/src/modules/delivery/delivery.plan-catalog-service.ts`
- `apps/api/src/modules/delivery/delivery.plan-catalog-controller.ts`
- `apps/api/src/modules/delivery/delivery.routes.ts`
- `apps/api/src/modules/delivery/delivery.subscriptions-repository.ts`
- `apps/api/src/modules/delivery/__tests__/plan-catalog-fake.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.ai-plans.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.subscriptions.test.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts`
- `sdk/src/plan-catalog.ts`
- `sdk/src/plan-catalog.test.ts`
- `sdk/src/resources/plan-catalog.ts`
- `sdk/src/ai-catalog/seed/types.ts`
- `sdk/src/ai-catalog/seed/plans.ts` (new)
- `sdk/src/ai-catalog/seed/index.ts`
- `sdk/src/ai-catalog/seed/seed.test.ts`
- `src/features/delivery/components/ai-plan-row.tsx` (new)
- `src/features/delivery/components/ai-plan-row.test.tsx` (new)

## Migration SQL

`apps/api/prisma/migrations/20261206020000_shared_and_private_ai_plans/migration.sql`:

```sql
-- Shared and private AI plans, plus plan-to-model-family links (D12, PROJ-368).
--
-- Data migration note:
-- Repointing existing tenant plans whose (provider_key, key) matches a seeded
-- shared plan (moving their subscriptions and aliases to the shared plan and
-- deleting the tenant row) is intentionally performed by `applySeedPlans()`
-- during `pnpm ai-catalog:seed`, not in this SQL migration, because the seeded
-- shared plan rows do not exist when this migration runs.

-- Replace composite (tenant_id, id) FKs referencing projects_ai_plans with id-only FKs
-- so shared plans (tenant_id IS NULL) can be referenced by supersession, aliases, and subscriptions.
ALTER TABLE "projects_ai_plans" DROP CONSTRAINT "projects_ai_plans_tenant_id_supersedes_plan_id_fkey";
ALTER TABLE "projects_ai_plan_aliases" DROP CONSTRAINT "projects_ai_plan_aliases_tenant_id_plan_id_fkey";
ALTER TABLE "projects_subscriptions" DROP CONSTRAINT "projects_subscriptions_tenant_id_plan_id_fkey";

DROP INDEX "projects_ai_plans_tenant_id_supersedes_plan_id_idx";
DROP INDEX "projects_ai_plans_tenant_id_id_key";
DROP INDEX "projects_ai_plan_aliases_tenant_id_plan_id_idx";

ALTER TABLE "projects_ai_plans" ALTER COLUMN "tenant_id" DROP NOT NULL;
ALTER TABLE "projects_ai_plan_aliases" ALTER COLUMN "tenant_id" DROP NOT NULL;

-- Prisma cannot express a partial unique index; enforce uniqueness of shared plans (tenant_id IS NULL).
CREATE UNIQUE INDEX "projects_ai_plans_shared_provider_key_key_key"
  ON "projects_ai_plans" ("provider_key", "key")
  WHERE "tenant_id" IS NULL;

CREATE INDEX "projects_subscriptions_plan_id_idx"
  ON "projects_subscriptions" ("plan_id");

ALTER TABLE "projects_ai_plans"
  ADD CONSTRAINT "projects_ai_plans_supersedes_plan_id_fkey"
  FOREIGN KEY ("supersedes_plan_id") REFERENCES "projects_ai_plans"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "projects_ai_plan_aliases"
  ADD CONSTRAINT "projects_ai_plan_aliases_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "projects_ai_plans"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_subscriptions"
  ADD CONSTRAINT "projects_subscriptions_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "projects_ai_plans"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Model families included in each AI plan (no FK to projects_ai_model_families so seeds
-- can reference families before catalog sync creates them).
CREATE TABLE "projects_ai_plan_model_families" (
  "id" TEXT NOT NULL,
  "plan_id" TEXT NOT NULL,
  "family_key" TEXT NOT NULL,
  "notes" TEXT,
  "created_at" BIGINT NOT NULL,

  CONSTRAINT "projects_ai_plan_model_families_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_ai_plan_model_families_plan_id_fkey"
    FOREIGN KEY ("plan_id") REFERENCES "projects_ai_plans"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_ai_plan_model_families_plan_id_family_key_key"
  ON "projects_ai_plan_model_families" ("plan_id", "family_key");

CREATE INDEX "projects_ai_plan_model_families_family_key_idx"
  ON "projects_ai_plan_model_families" ("family_key");
```

## Seeded Plans (checked 2026-12-06)

| Plan (`providerKey/key`) | Prices (USD) | Included Families | Source URL | Quoted Vendor Line(s) | Left Null / Omitted |
| --- | --- | --- | --- | --- | --- |
| **Claude Pro** (`anthropic/claude-pro`) | $20/mo (monthly); $200/yr (annual, $17/mo) | `claude-opus`, `claude-sonnet`, `claude-haiku`, `claude-fable` | https://claude.com/pricing | `"$17 Per month with annual subscription discount ($200 billed up front). $20 if billed monthly."` / `"More usage than Free, every 5 hours and every week*"` | `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`, `effectiveFrom`, `effectiveTo`; numeric message counts |
| **Claude Max 5x** (`anthropic/claude-max-5x`) | $100/mo (monthly) | `claude-opus`, `claude-sonnet`, `claude-haiku`, `claude-fable` | https://claude.com/pricing | `"Max — For all-day work — $100 Per month"` / `"5x Pro usage every 5 hours and every week*"` / `"Fable included, up to half your weekly limit"` / `"$100 a month in API credits to build on the Claude Platform"` | Annual price (monthly only); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; numeric message counts |
| **Claude Max 20x** (`anthropic/claude-max-20x`) | $200/mo (monthly) | `claude-opus`, `claude-sonnet`, `claude-haiku`, `claude-fable` | https://claude.com/pricing | `"Ultra — For your longest tasks — $200 Per month"` / `"No 5-hour limit‡"` / `"10x Pro usage every week*"` / `"$200 a month in API credits, up from $100 on Max"` | Annual price (monthly only); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; numeric message counts |
| **ChatGPT Plus** (`openai/chatgpt-plus`) | $20/mo (monthly) | `gpt-sol`, `gpt-astra`, `gpt-luna`, `gpt-terra`, `gpt` | https://chatgpt.com/pricing/ | `"Plus — Best for advanced work and productivity"` ($20/month USD confirmed via openai.com) / `"Everyday text chats: Unlimited*"` / `"Expanded messages and uploads; Expanded Codex usage; Limits apply."` | Annual price (not offered); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; numeric rolling caps (`windowMinutes: null`) |
| **ChatGPT Pro** (`openai/chatgpt-pro`) | $100/mo (Pro 100), $200/mo (Pro 200), $500/mo (Pro 500) | `gpt-sol`, `gpt-astra`, `gpt-luna`, `gpt-terra`, `gpt` | https://chatgpt.com/pricing/ | `"Pro — Best for research and coding — From / month"` / `"Your choice of 3 usage tiers"` (`"ChatGPT Pricing > Consumer > Pro $100"` in SSR data; $100/$200/$500 tiers confirmed via openai.com) | Annual price (not offered); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; numeric rolling caps (`windowMinutes: null`) |
| **Google AI Pro** (`google/google-ai-pro`) | $19.99/mo (monthly); $199.99/yr (annual) | `gemini` | https://one.google.com/intl/en_us/about/google-ai-plans/ | `"Monthly ($19.99)"` / `"Annual ($199.99)"` / `"Includes Gemini 4 Neon"` / `"200 compute units per month"` / `"$10 monthly credits"` | `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; exact per-window Gemini request caps (`windowMinutes: null`) |
| **Google AI Ultra** (`google/google-ai-ultra`) | $99.99/mo (Ultra 5x); $199.99/mo (Ultra 20x) | `gemini` | https://one.google.com/intl/en_us/about/google-ai-plans/ | `"$99.99/mo - Ultra plans are billed monthly only"` / `"5x higher usage limits in Gemini than Pro plan"` / `"Google AI Ultra 5x"` / `"Google AI Ultra 20x"` ($199.99/mo confirmed via Google AI plans) / `"2,000 compute units per month"` | Annual price (billed monthly only); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; exact per-window Gemini request caps |
| **GitHub Copilot Pro** (`github-copilot/github-copilot-pro`) | $10/user/mo (monthly) | `claude-haiku`, `claude-sonnet`, `claude-fable`, `gpt`, `gpt-sol`, `gpt-luna`, `gpt-terra`, `gpt-astra`, `gemini` | https://github.com/features/copilot/plans | `"Pro — $10 USD per user / month"` / `"Unlimited code completion and next edit suggestions"` / `"$15 monthly total credits for Pro"` (`"$10 per month"` base + `"$5 per month"` flex) | Annual price (not listed on plans page); `zeroRetentionAvailable` |
| **GitHub Copilot Pro+** (`github-copilot/github-copilot-pro-plus`) | $39/user/mo (monthly) | `claude-opus`, `claude-sonnet`, `claude-haiku`, `claude-fable`, `gpt`, `gpt-sol`, `gpt-luna`, `gpt-terra`, `gpt-astra`, `gemini` | https://github.com/features/copilot/plans | `"Pro+ — $39 USD per user / month"` / `"Access to premium models, including Opus"` / `"4x+ included usage than Pro"` / `"$70 monthly total credits for Pro+"` (`"$39 per month"` base + `"$31 per month"` flex) | Annual price (not listed on plans page); `zeroRetentionAvailable` |
| **Cursor Pro** (`cursor/cursor-pro`) | $20/seat/mo (monthly) | `claude`, `gpt`, `gemini` | https://cursor.com/pricing | Direct curl returned HTTP 403; `$20/mo` and monthly frontier model usage pool verified via `cursor.com` search results | Annual discount price (not directly verifiable due to HTTP 403); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; exact per-model limits |
| **Cursor Ultra** (`cursor/cursor-ultra`) | $200/seat/mo (monthly) | `claude`, `gpt`, `gemini` | https://cursor.com/pricing | Direct curl returned HTTP 403; `$200/mo` and `20x` Pro usage pool verified via `cursor.com` search results | Annual discount price (not directly verifiable due to HTTP 403); `trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable`; exact per-model limits |
| **OpenRouter Credits** (`openrouter/openrouter-credits`) | Pay-as-you-go (`prices: []`, 5.5% platform fee on credit purchases) | `[]` (`"700+ models"` across `"100+ providers"`) | https://openrouter.ai/pricing | `"Standard: Pay-as-you-go"` / `"Platform fees: Standard 5.5%"` / `"Standard and Business have no minimums and no lock-in."` / `"OpenRouter sets no plan-based rate limit on paid models."` / `"Free models are capped at 20 requests per minute and 50 per day, rising to 1,000 per day once your account has bought at least $10 of credits."` / `"No. We do not train on your data. ... Zero Data Retention routing is available on every plan."` | Fixed recurring price (`prices: []`); individual family enumeration (`families: []`, not listed on `/pricing`) |

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Prisma client generate | `PROJECTS_DATABASE_URL=... (cd apps/api && node src/scripts/prisma-generate.mjs)` | `Generated Prisma Client (7.9.1) to ./src/db/generated/prisma` (exit 0) | observed (pass) |
| Database schema check | `PROJECTS_DATABASE_URL=... node scripts/check-database-schema.mjs` | 0 violations on `AiPlan`, `AiPlanAlias`, `AiPlanModelFamily`, `Subscription`; 0 stale baseline entries (exit 1 due to 11 pre-existing violations on `AgentLimitReading`, `AgentLimitReadingHourly`, `IssueClaim`, `Machine`) | observed (0 new violations) |
| SDK unit tests | `eight76 heavy --class check -- (cd sdk && npx vitest run src/ai-catalog/seed src/plan-catalog.test.ts --maxWorkers=1)` | `Test Files 3 passed (3), Tests 30 passed (30)` | observed (pass) |
| API unit tests (initial run) | `eight76 heavy --class check -- (cd apps/api && npx vitest run src/modules/delivery/__tests__/delivery.ai-plans.test.ts src/modules/delivery/__tests__/delivery.subscriptions.test.ts src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts --maxWorkers=1)` | 29/30 passed (`delivery.ai-plans.test.ts` and `delivery.subscriptions.test.ts` passed; 1 alias array-order assertion in `ai-catalog.seed.test.ts` fixed afterward) | observed (re-run blocked by host busy below) |
| Full typecheck + re-run vitest + web vitest | `eight76 heavy --class check -- bash -c '... tsc --noEmit (sdk, api, web, cli, mcp) + vitest (sdk, api, web) ...'` | Exit 75 after 1200s wait: `876-host-busy: machine=hz-main class=check key=native-ai-catalog:check waited=1200s retry-after=60s holder: none (2971 MB available, 4055 MB required)` (`hz-main` stayed at 2.6–2.9 GB free with 2 other heavy checks queued) | could-not-run-here: host busy |
| `docs.check` workflow | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused by 876 delegated credential: `You may not check docs: project is outside the authorized scope.` (`projects_context` also reported `docs gate: off` and no predicted docs requirements) | could-not-run-here: 876 scope |

## Deviations

1. **SDK plan schema file path:** The brief mentioned `sdk/src/types.ts` (grep `aiPlanSchema`), whereas `aiPlanSchema` and all plan catalog schemas live in `sdk/src/plan-catalog.ts` (re-exported by `sdk/src/index.ts` and `sdk/src/contracts.ts`). Updated `sdk/src/plan-catalog.ts` directly.
2. **Existing web UI:** Grepping `src/` for `aiPlans`, `AiPlan`, `ai-plans`, and `plan-catalog` showed no existing web plan list or subscription form in the repository yet (Phase 10 adds `/runs/ai-catalog/plans`). Added a reusable `AiPlanRow` component and unit test (`src/features/delivery/components/ai-plan-row.tsx`, `ai-plan-row.test.tsx`) without creating any new page.
3. **Anthropic plan naming as of 2026-12-06:** On `https://claude.com/pricing`, Anthropic currently labels the $100/mo 5x tier "Max" and the $200/mo tier "Ultra" ("10x Pro usage every week*, No 5-hour limit‡"). Kept the Brief's requested keys/names (`claude-max-5x` / `Claude Max 5x`, `claude-max-20x` / `Claude Max 20x`) and added `Claude Max`, `Max`, `Claude Ultra`, and `Ultra` as aliases plus explicit `notes` documenting the live vendor labels.
4. **Repository placement for plan seed queries:** Placed shared-plan seed/merge repository helpers in `apps/api/src/modules/delivery/delivery.plan-catalog-repository.ts` instead of `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts` to avoid conflicting with concurrent Phase 2 edits in the shared worktree.
5. **Advisory lock on shared-plan seed transactions:** Added `lockPlanSeed(tx)` (`pg_advisory_xact_lock(789, 2)`) inside `applySeedPlans()`'s per-plan transaction so concurrent `syncBootstrapAiCatalog()` invocations (tested in `ai-catalog.integrity.integration.test.ts`) do not race on the shared-plan partial unique index.
6. **Cursor pricing direct fetch:** Direct HTTP fetch to `https://cursor.com/pricing` returned HTTP 403; verified monthly prices and credit-pool descriptions via `cursor.com` search results and left annual pricing and data-treatment fields omitted/null with an explanatory note.

## Known limitations

- **Host memory prevented final typecheck & re-run vitest on `hz-main`:** `eight76 heavy --class check` waited the full 1200s and exited 75 (`2971 MB available, 4055 MB required`). The orchestrator should run `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`, the updated `ai-catalog.seed.test.ts` (post-fix), and `src/features/delivery/components/ai-plan-row.test.tsx` once host memory clears above 4 GB.
- **Repeated `ai-catalog:seed` vs enterprise overrides:** Requirement 3 runs the `(providerKey, key)` tenant-plan merge step inside `applySeedPlans()`. If an organization later creates a private tenant plan with the exact same `(providerKey, key)` as a seeded shared plan (Requirement 4 enterprise override), a subsequent `applySeedPlans()` run will merge and delete that tenant plan into the shared plan unless enterprise overrides use a distinct key (e.g. `claude-pro-enterprise`) or a future change scopes the merge to an explicit one-time migration flag.
- **876 `docs.check` scope:** The delegated credential was refused permission to run `docs.check` on `PROJ`; the orchestrator should run `docs.check` on the changed paths during integration.
