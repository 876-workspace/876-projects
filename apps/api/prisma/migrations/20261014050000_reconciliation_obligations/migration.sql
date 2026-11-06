CREATE TABLE "reconciliation_obligations" (
 "id" TEXT PRIMARY KEY, "tenant_id" TEXT NOT NULL, "organization_id" TEXT NOT NULL,
 "project_id" TEXT NOT NULL, "run_id" TEXT NOT NULL, "source_ref" TEXT NOT NULL,
 "fingerprint" TEXT NOT NULL, "payload" JSONB NOT NULL, "result" JSONB,
 "status" TEXT NOT NULL DEFAULT 'pending', "attempts" INTEGER NOT NULL DEFAULT 0,
 "next_attempt_at" BIGINT NOT NULL, "claimed_until" BIGINT,
 "last_error_code" TEXT, "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL,
 UNIQUE ("tenant_id", "run_id", "source_ref")
);
CREATE INDEX "reconciliation_obligations_due_idx" ON "reconciliation_obligations"("status", "next_attempt_at", "claimed_until");
