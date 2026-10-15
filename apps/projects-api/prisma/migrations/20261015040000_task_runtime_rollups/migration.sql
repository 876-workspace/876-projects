◇ injected env (7) from .env.development.local,.env.development,.env // tip: ⌘ suppress logs { quiet: true }
-- CreateTable
CREATE TABLE "projects_task_runtime_rollups" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "execution_id" TEXT,
    "computed_at" BIGINT NOT NULL,
    "window_start" BIGINT,
    "window_end" BIGINT,
    "elapsed_ms" BIGINT NOT NULL DEFAULT 0,
    "model_ms" BIGINT NOT NULL DEFAULT 0,
    "tool_ms" BIGINT NOT NULL DEFAULT 0,
    "human_wait_ms" BIGINT NOT NULL DEFAULT 0,
    "quiet_ms" BIGINT NOT NULL DEFAULT 0,
    "tool_count" INTEGER NOT NULL DEFAULT 0,
    "failed_tools" INTEGER NOT NULL DEFAULT 0,
    "edit_count" INTEGER NOT NULL DEFAULT 0,
    "files_touched" INTEGER NOT NULL DEFAULT 0,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "cost_usd" DECIMAL(18,8),
    "derived" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "projects_task_runtime_rollups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_task_runtime_rollups_tenant_id_run_id_idx" ON "projects_task_runtime_rollups"("tenant_id", "run_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_task_runtime_rollups_tenant_id_run_id_task_id_key" ON "projects_task_runtime_rollups"("tenant_id", "run_id", "task_id");

-- AddForeignKey
ALTER TABLE "projects_task_runtime_rollups" ADD CONSTRAINT "projects_task_runtime_rollups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

