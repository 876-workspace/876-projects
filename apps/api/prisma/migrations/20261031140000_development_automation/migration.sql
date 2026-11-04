-- Magic-word tiers on development links, per-project branch format and opt-ins,
-- shadow-mode rules with precedence inputs, per-delivery audit columns, and the
-- tombstone and linkback idempotency tables. All additive.

-- AlterTable
ALTER TABLE "work_item_development_links"
  ADD COLUMN "tier" TEXT,
  ADD COLUMN "reference_source" TEXT;

-- Webhook links predate magic words and fired automations as closing links.
-- Manual and Run evidence links keep a null tier and never fire automations.
UPDATE "work_item_development_links"
  SET "tier" = 'closing', "reference_source" = 'branch'
  WHERE "metadata"->>'source' = 'github-webhook' OR "metadata"->>'source' = 'github-signed-merge';

-- AlterTable
ALTER TABLE "projects_github_project_configs"
  ADD COLUMN "branch_format" TEXT NOT NULL DEFAULT '{identifier}-{slug}',
  ADD COLUMN "linkbacks_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancel_closes_pull_requests" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "projects_automation_rules"
  ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "team_id" TEXT,
  ADD COLUMN "development_conditions" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "projects_automation_runs"
  ADD COLUMN "delivery_id" TEXT,
  ADD COLUMN "issue_id" TEXT,
  ADD COLUMN "selected_reason" TEXT,
  ADD COLUMN "skip_reason" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "projects_aruns_rule_delivery_issue_uidx"
  ON "projects_automation_runs"("rule_id", "delivery_id", "issue_id");

-- CreateTable
CREATE TABLE "development_link_suppressions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "development_link_suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "development_linkbacks" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "pull_request_id" TEXT NOT NULL,
    "comment_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "development_linkbacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "development_link_suppressions_tenant_id_work_item_id_idx"
  ON "development_link_suppressions"("tenant_id", "work_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "development_link_suppressions_work_item_id_kind_external_id_key"
  ON "development_link_suppressions"("work_item_id", "kind", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "development_linkbacks_work_item_id_pull_request_id_key"
  ON "development_linkbacks"("work_item_id", "pull_request_id");

-- AddForeignKey
ALTER TABLE "development_link_suppressions"
  ADD CONSTRAINT "development_link_suppressions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "development_linkbacks"
  ADD CONSTRAINT "development_linkbacks_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
