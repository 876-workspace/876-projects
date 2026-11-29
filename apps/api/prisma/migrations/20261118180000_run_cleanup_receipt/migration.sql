-- Migration: add projects_run_cleanup_receipts
-- One cleanup_receipt per Run; re-running finalize updates it.

CREATE TABLE "projects_run_cleanup_receipts" (
    "id"         TEXT        NOT NULL,
    "tenant_id"  TEXT        NOT NULL,
    "run_id"     TEXT        NOT NULL,
    "steps"      JSONB       NOT NULL,
    "remaining"  JSONB       NOT NULL DEFAULT '[]',
    "recovery"   TEXT,
    "created_at" BIGINT      NOT NULL,
    "updated_at" BIGINT      NOT NULL,

    CONSTRAINT "projects_run_cleanup_receipts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_run_cleanup_receipts_run_id_key" UNIQUE ("run_id")
);

CREATE INDEX "projects_run_cleanup_receipts_tenant_id_run_id_idx"
    ON "projects_run_cleanup_receipts" ("tenant_id", "run_id");

ALTER TABLE "projects_run_cleanup_receipts"
    ADD CONSTRAINT "projects_run_cleanup_receipts_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "projects_runs" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
