CREATE TABLE "historical_run_reconciliations" (
 "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "run_id" TEXT NOT NULL UNIQUE,
 "reconciliation_basis" TEXT NOT NULL, "actor_id" TEXT NOT NULL,
 "source_evidence" JSONB NOT NULL, "missing_evidence" JSONB NOT NULL,
 "original_status" TEXT NOT NULL, "created_at" BIGINT NOT NULL
);
