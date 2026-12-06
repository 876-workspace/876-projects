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
