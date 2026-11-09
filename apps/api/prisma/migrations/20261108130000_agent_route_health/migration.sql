CREATE TABLE "projects_agent_route_health" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "scope_key" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "account" TEXT,
    "model" TEXT,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "reset_at" BIGINT,
    "detail" TEXT,
    "observed_at" BIGINT NOT NULL,
    "observed_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_agent_route_health_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_agent_route_health_status_check" CHECK ("status" IN ('suspended', 'healthy')),
    CONSTRAINT "projects_agent_route_health_reason_check" CHECK ("reason" IS NULL OR "reason" IN ('quota', 'auth', 'invalid-model', 'startup'))
);

CREATE UNIQUE INDEX "projects_agent_route_health_tenant_id_scope_key_key" ON "projects_agent_route_health"("tenant_id", "scope_key");
CREATE INDEX "projects_agent_route_health_tenant_id_status_reset_at_idx" ON "projects_agent_route_health"("tenant_id", "status", "reset_at");
CREATE INDEX "projects_agent_route_health_tenant_id_harness_key_idx" ON "projects_agent_route_health"("tenant_id", "harness_key");
CREATE INDEX "projects_agent_route_health_observed_by_execution_id_idx" ON "projects_agent_route_health"("observed_by_execution_id");

ALTER TABLE "projects_agent_route_health"
    ADD CONSTRAINT "projects_agent_route_health_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_agent_route_health"
    ADD CONSTRAINT "projects_agent_route_health_observed_by_execution_id_fkey"
    FOREIGN KEY ("observed_by_execution_id") REFERENCES "projects_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
