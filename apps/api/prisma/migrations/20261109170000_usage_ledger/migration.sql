ALTER TABLE "projects_execution_usage" ADD COLUMN "pricing_id" TEXT;

CREATE TABLE "projects_usage_observations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "run_id" TEXT,
    "project_id" TEXT,
    "harness_key" TEXT,
    "model_key" TEXT,
    "raw_model" TEXT,
    "source" TEXT NOT NULL,
    "source_event_id" TEXT NOT NULL,
    "source_fingerprint" TEXT,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "cached_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "cache_write_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "reasoning_tokens" INTEGER NOT NULL DEFAULT 0,
    "reported_cost" DECIMAL(18,8),
    "quality" TEXT NOT NULL,
    "observed_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_usage_observations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects_agent_limit_snapshots" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "host_id" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "account_ref" TEXT NOT NULL,
    "window_kind" TEXT NOT NULL,
    "scope_model" TEXT,
    "used_percent" DOUBLE PRECISION NOT NULL,
    "resets_at" BIGINT,
    "observed_at" BIGINT NOT NULL,

    CONSTRAINT "projects_agent_limit_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_usage_observations_tenant_id_source_source_event_i_key" ON "projects_usage_observations"("tenant_id", "source", "source_event_id");
CREATE INDEX "projects_usage_observations_tenant_id_execution_id_idx" ON "projects_usage_observations"("tenant_id", "execution_id");
CREATE INDEX "projects_usage_observations_tenant_id_project_id_observed_a_idx" ON "projects_usage_observations"("tenant_id", "project_id", "observed_at");
CREATE UNIQUE INDEX "projects_agent_limit_snapshots_tenant_id_host_id_harness_ke_key" ON "projects_agent_limit_snapshots"("tenant_id", "host_id", "harness_key", "account_ref", "window_kind", "scope_model") NULLS NOT DISTINCT;
CREATE INDEX "projects_agent_limit_snapshots_tenant_id_harness_key_obser_idx" ON "projects_agent_limit_snapshots"("tenant_id", "harness_key", "observed_at");

ALTER TABLE "projects_usage_observations" ADD CONSTRAINT "projects_usage_observations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_agent_limit_snapshots" ADD CONSTRAINT "projects_agent_limit_snapshots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
