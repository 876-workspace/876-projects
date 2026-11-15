-- Per-tenant cryptographic salt for opaque account references
ALTER TABLE "projects_tenants"
  ADD COLUMN "account_ref_salt" TEXT;

-- Logical provider accounts and per-machine harness instances
CREATE TABLE "projects_accounts" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "account_ref" TEXT NOT NULL,
  "owner_user_id" TEXT,
  "visibility" TEXT NOT NULL DEFAULT 'private',
  "provider_key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "plan_id" TEXT,
  "plan_label" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "renews_at" BIGINT,
  "renew" TEXT,
  "notes" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,

  CONSTRAINT "projects_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_accounts_visibility_check" CHECK ("visibility" IN ('private', 'organization')),
  CONSTRAINT "projects_accounts_kind_check" CHECK ("kind" IN ('subscription', 'api', 'install')),
  CONSTRAINT "projects_accounts_status_check" CHECK ("status" IN ('active', 'exhausted', 'suspended', 'disabled')),
  CONSTRAINT "projects_accounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_accounts_tenant_id_account_ref_key"
  ON "projects_accounts"("tenant_id", "account_ref");

CREATE INDEX "projects_accounts_tenant_id_provider_key_idx"
  ON "projects_accounts"("tenant_id", "provider_key");

CREATE INDEX "projects_accounts_tenant_id_owner_user_id_idx"
  ON "projects_accounts"("tenant_id", "owner_user_id");

CREATE TABLE "projects_account_instances" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "machine_id" TEXT NOT NULL,
  "harness_key" TEXT NOT NULL,
  "config_location" TEXT NOT NULL,
  "t3_instance_id" TEXT,
  "last_seen_at" BIGINT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,

  CONSTRAINT "projects_account_instances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_account_instances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_account_instances_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "projects_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_account_instances_machine_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_account_instances_machine_harness_config_key"
  ON "projects_account_instances"("tenant_id", "machine_id", "harness_key", "config_location");

CREATE INDEX "projects_account_instances_tenant_id_account_id_idx"
  ON "projects_account_instances"("tenant_id", "account_id");

CREATE INDEX "projects_account_instances_tenant_id_machine_id_idx"
  ON "projects_account_instances"("tenant_id", "machine_id");

-- Open quota window metadata, provenance, and confidence on limit snapshots
ALTER TABLE "projects_agent_limit_snapshots"
  ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'account',
  ADD COLUMN "raw_id" TEXT,
  ADD COLUMN "unit" TEXT,
  ADD COLUMN "used" DOUBLE PRECISION,
  ADD COLUMN "limit" DOUBLE PRECISION,
  ADD COLUMN "confidence" TEXT NOT NULL DEFAULT 'medium';

ALTER TABLE "projects_agent_limit_snapshots"
  DROP CONSTRAINT IF EXISTS "projects_agent_limit_snapshots_provenance_check",
  ADD CONSTRAINT "projects_agent_limit_snapshots_provenance_check"
    CHECK ("provenance" IN ('t3', 'reader', 'reported', 'probed', 'error', 'inferred', 'manual')),
  ADD CONSTRAINT "projects_agent_limit_snapshots_confidence_check"
    CHECK ("confidence" IN ('high', 'medium', 'low'));

CREATE INDEX "projects_agent_limit_snapshots_tenant_id_account_ref_idx"
  ON "projects_agent_limit_snapshots"("tenant_id", "account_ref");

-- Re-key route health from instance account label to opaque account reference
ALTER TABLE "projects_agent_route_health"
  RENAME COLUMN "account" TO "account_ref";

CREATE INDEX "projects_agent_route_health_account_bucket_idx"
  ON "projects_agent_route_health"("tenant_id", "harness_key", "account_ref", "bucket");
