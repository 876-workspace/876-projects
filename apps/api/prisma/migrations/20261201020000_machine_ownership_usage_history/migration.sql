-- Machine ownership (D05). Existing machines keep a null owner: the data holds no
-- enrolling user to backfill. A null-owner machine is visible to service
-- credentials only, until its owner re-enrolls it or sets an owner.
ALTER TABLE "projects_machines"
  ADD COLUMN "owner_user_id" TEXT,
  ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'private';
CREATE INDEX "projects_machines_tenant_id_owner_user_id_idx"
  ON "projects_machines"("tenant_id", "owner_user_id");

-- AgentLimitSnapshot key: scope_model is nullable, so the old unique index let
-- Postgres keep several account-wide rows for one window. Merge those first,
-- keeping the newest reading (ties: the larger id), then make NULLs equal.
DELETE FROM "projects_agent_limit_snapshots" s
USING "projects_agent_limit_snapshots" newer
WHERE s."scope_model" IS NULL
  AND newer."scope_model" IS NULL
  AND s."tenant_id" = newer."tenant_id"
  AND s."harness_key" = newer."harness_key"
  AND s."account_ref" = newer."account_ref"
  AND s."bucket" = newer."bucket"
  AND s."window_kind" = newer."window_kind"
  AND (s."observed_at", s."id") < (newer."observed_at", newer."id");

DROP INDEX "projects_agent_limit_snapshots_account_bucket_window_key";
CREATE UNIQUE INDEX "projects_agent_limit_snapshots_account_bucket_window_key"
  ON "projects_agent_limit_snapshots"
  ("tenant_id", "harness_key", "account_ref", "bucket", "window_kind", "scope_model")
  NULLS NOT DISTINCT;

-- Change-only usage history (D06).
CREATE TABLE "projects_agent_limit_readings" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "observed_on_machine_id" TEXT NOT NULL,
  "harness_key" TEXT NOT NULL,
  "account_ref" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "window_kind" TEXT NOT NULL,
  "scope_model" TEXT NOT NULL DEFAULT '',
  "state" TEXT NOT NULL,
  "cleared" BOOLEAN NOT NULL DEFAULT false,
  "used_percent" DOUBLE PRECISION,
  "resets_at" BIGINT,
  "observed_at" BIGINT NOT NULL,
  CONSTRAINT "projects_agent_limit_readings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_agent_limit_readings_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_agent_limit_readings_window_time_key"
  ON "projects_agent_limit_readings"
  ("tenant_id", "harness_key", "account_ref", "bucket", "window_kind", "scope_model", "observed_at");
CREATE INDEX "projects_agent_limit_readings_tenant_id_account_ref_observed_at_idx"
  ON "projects_agent_limit_readings"("tenant_id", "account_ref", "observed_at");
CREATE INDEX "projects_agent_limit_readings_observed_at_idx"
  ON "projects_agent_limit_readings"("observed_at");

CREATE TABLE "projects_agent_limit_hourly" (
  "tenant_id" TEXT NOT NULL,
  "harness_key" TEXT NOT NULL,
  "account_ref" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "window_kind" TEXT NOT NULL,
  "scope_model" TEXT NOT NULL DEFAULT '',
  "hour_start" BIGINT NOT NULL,
  "min_percent" DOUBLE PRECISION,
  "max_percent" DOUBLE PRECISION,
  "last_percent" DOUBLE PRECISION,
  "last_state" TEXT NOT NULL,
  "readings" INTEGER NOT NULL,
  CONSTRAINT "projects_agent_limit_hourly_pkey"
    PRIMARY KEY ("tenant_id", "harness_key", "account_ref", "bucket", "window_kind", "scope_model", "hour_start"),
  CONSTRAINT "projects_agent_limit_hourly_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_agent_limit_hourly_hour_start_idx"
  ON "projects_agent_limit_hourly"("hour_start");

-- Collection lease (D02): one machine reads each account at a time.
CREATE TABLE "projects_account_collection_leases" (
  "tenant_id" TEXT NOT NULL,
  "account_ref" TEXT NOT NULL,
  "holder_machine_id" TEXT NOT NULL,
  "acquired_at" BIGINT NOT NULL,
  "expires_at" BIGINT NOT NULL,
  CONSTRAINT "projects_account_collection_leases_pkey" PRIMARY KEY ("tenant_id", "account_ref"),
  CONSTRAINT "projects_account_collection_leases_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
