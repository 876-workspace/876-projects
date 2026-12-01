-- Execution requests reuse the dispatch item and its attempts; the request adds
-- only the target machine, the wait reason, the memory it reserves and its expiry.
ALTER TABLE "projects_run_dispatch_items"
  ADD COLUMN "machine_id" TEXT,
  ADD COLUMN "reason_code" TEXT,
  ADD COLUMN "reason_detail" TEXT,
  ADD COLUMN "memory_mb" INTEGER,
  ADD COLUMN "expires_at" BIGINT;

CREATE INDEX "projects_run_dispatch_items_tenant_id_machine_id_state_idx"
  ON "projects_run_dispatch_items" ("tenant_id", "machine_id", "state");
