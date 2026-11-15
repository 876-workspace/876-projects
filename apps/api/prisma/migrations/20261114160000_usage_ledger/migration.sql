-- The usage ledger is one row per account, bucket and window with no machine
-- in its key, so a reading taken on one machine answers the others.
ALTER TABLE "projects_agent_limit_snapshots"
  DROP CONSTRAINT "projects_agent_limit_snapshots_tenant_id_machine_id_fkey";
ALTER TABLE "projects_agent_limit_snapshots"
  RENAME COLUMN "machine_id" TO "observed_on_machine_id";

ALTER TABLE "projects_agent_limit_snapshots"
  ADD COLUMN "bucket" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "window_minutes" INTEGER,
  ADD COLUMN "state" TEXT NOT NULL DEFAULT 'available',
  ADD COLUMN "provenance" TEXT NOT NULL DEFAULT 'reported',
  ALTER COLUMN "used_percent" DROP NOT NULL;

UPDATE "projects_agent_limit_snapshots"
SET "bucket" = "harness_key",
    "state" = CASE WHEN "used_percent" >= 100 THEN 'exhausted' ELSE 'available' END,
    "window_minutes" = CASE "window_kind" WHEN 'session' THEN 300 WHEN 'weekly' THEN 10080 END,
    "window_kind" = CASE "window_kind" WHEN 'session' THEN 'five_hour' ELSE "window_kind" END;

ALTER TABLE "projects_agent_limit_snapshots" ALTER COLUMN "bucket" DROP DEFAULT;

-- Readings that now share a key keep only the newest.
DELETE FROM "projects_agent_limit_snapshots" a
USING "projects_agent_limit_snapshots" b
WHERE a."tenant_id" = b."tenant_id"
  AND a."harness_key" = b."harness_key"
  AND a."account_ref" = b."account_ref"
  AND a."bucket" = b."bucket"
  AND a."window_kind" = b."window_kind"
  AND a."scope_model" IS NOT DISTINCT FROM b."scope_model"
  AND (
    a."observed_at" < b."observed_at"
    OR (a."observed_at" = b."observed_at" AND a."id" < b."id")
  );

DROP INDEX "projects_agent_limit_snapshots_machine_account_window_key";
CREATE UNIQUE INDEX "projects_agent_limit_snapshots_account_bucket_window_key"
  ON "projects_agent_limit_snapshots"(
    "tenant_id", "harness_key", "account_ref", "bucket", "window_kind", "scope_model"
  ) NULLS NOT DISTINCT;

ALTER TABLE "projects_agent_limit_snapshots"
  ADD CONSTRAINT "projects_agent_limit_snapshots_state_check"
    CHECK ("state" IN ('available', 'exhausted')),
  ADD CONSTRAINT "projects_agent_limit_snapshots_provenance_check"
    CHECK ("provenance" IN ('reported', 'probed', 'error', 'inferred', 'manual')),
  ADD CONSTRAINT "projects_agent_limit_snapshots_tenant_id_observed_on_machine_id_fkey"
    FOREIGN KEY ("tenant_id", "observed_on_machine_id")
    REFERENCES "projects_machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "projects_agent_route_health" ADD COLUMN "bucket" TEXT;
