◇ injected env (7) from .env.development.local,.env.development,.env // tip: ⌘ enable debugging { debug: true }
-- AlterTable
ALTER TABLE "projects_verifications" ADD COLUMN     "evidence_provenance" TEXT;

-- CreateTable
CREATE TABLE "projects_runtime_observer_instances" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "external_session_id" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "harness_version" TEXT,
    "capabilities_json" JSONB,
    "health" TEXT NOT NULL DEFAULT 'starting',
    "last_heartbeat_at" BIGINT,
    "last_recognized_event_at" BIGINT,
    "recognized_event_count" INTEGER NOT NULL DEFAULT 0,
    "recognized_class_counts" JSONB,
    "malformed_event_count" INTEGER NOT NULL DEFAULT 0,
    "started_at" BIGINT NOT NULL,
    "stopped_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_runtime_observer_instances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_runtime_observer_credentials" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "observer_instance_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "scopes" JSONB,
    "expires_at" BIGINT NOT NULL,
    "revoked_at" BIGINT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_runtime_observer_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_runtime_session_bindings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "external_session_id" TEXT NOT NULL,
    "harness_session_id" TEXT,
    "execution_id" TEXT,
    "binding_generation" INTEGER NOT NULL,
    "observer_instance_id" TEXT NOT NULL,
    "bound_at" BIGINT NOT NULL,
    "ended_at" BIGINT,

    CONSTRAINT "projects_runtime_session_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_runtime_events" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "source_event_id" TEXT NOT NULL,
    "execution_id" TEXT,
    "external_session_id" TEXT NOT NULL,
    "binding_generation" INTEGER NOT NULL,
    "observer_instance_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "occurred_at" BIGINT NOT NULL,
    "received_at" BIGINT NOT NULL,
    "source" TEXT NOT NULL,
    "source_event_name" TEXT,
    "turn_id" TEXT,
    "parent_event_id" TEXT,
    "native_item_id" TEXT,
    "safe_attributes_json" JSONB,
    "omitted_attributes" JSONB,
    "credential_id" TEXT NOT NULL,
    "session_binding_id" TEXT NOT NULL,
    "signature_version" INTEGER NOT NULL,

    CONSTRAINT "projects_runtime_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_execution_turns" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT,
    "external_session_id" TEXT NOT NULL,
    "binding_generation" INTEGER NOT NULL,
    "native_turn_id" TEXT,
    "started_at" BIGINT NOT NULL,
    "ended_at" BIGINT,
    "stop_reason" TEXT,
    "provenance" TEXT NOT NULL,

    CONSTRAINT "projects_execution_turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_execution_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT,
    "external_session_id" TEXT NOT NULL,
    "binding_generation" INTEGER NOT NULL,
    "native_item_id" TEXT,
    "turn_id" TEXT,
    "parent_item_id" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "started_at" BIGINT NOT NULL,
    "ended_at" BIGINT,
    "duration_ms" INTEGER,
    "safe_attributes_json" JSONB,
    "content_ref" TEXT,
    "provenance" TEXT NOT NULL,

    CONSTRAINT "projects_execution_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_model_calls" (
    "item_id" TEXT NOT NULL,
    "model" TEXT,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "tokens_cached" INTEGER,
    "latency_ms" INTEGER,
    "cost_usd" DECIMAL(18,8),
    "status_code" TEXT,
    "retry_of" TEXT,

    CONSTRAINT "projects_model_calls_pkey" PRIMARY KEY ("item_id")
);

-- CreateTable
CREATE TABLE "projects_execution_runtime_projections" (
    "execution_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "observer_health" TEXT,
    "native_session_state" TEXT,
    "runtime_activity" TEXT NOT NULL,
    "current_activity" TEXT,
    "current_activity_at" BIGINT,
    "coverage_json" JSONB,
    "last_runtime_event_at" BIGINT,
    "last_mcp_activity_at" BIGINT,
    "quota_state_json" JSONB,
    "open_turn_id" TEXT,
    "open_turn_started_at" BIGINT,
    "approval_requested_at" BIGINT,
    "approval_decided_at" BIGINT,
    "quota_exhausted_at" BIGINT,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_execution_runtime_projections_pkey" PRIMARY KEY ("execution_id")
);

-- CreateIndex
CREATE INDEX "projects_runtime_observer_instances_tenant_id_health_idx" ON "projects_runtime_observer_instances"("tenant_id", "health");

-- CreateIndex
CREATE UNIQUE INDEX "projects_runtime_observer_instances_tenant_id_external_sess_key" ON "projects_runtime_observer_instances"("tenant_id", "external_session_id");

-- CreateIndex
CREATE INDEX "projects_runtime_observer_credentials_tenant_id_observer_in_idx" ON "projects_runtime_observer_credentials"("tenant_id", "observer_instance_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_runtime_observer_credentials_tenant_id_token_hash_key" ON "projects_runtime_observer_credentials"("tenant_id", "token_hash");

-- CreateIndex
CREATE INDEX "projects_runtime_session_bindings_tenant_id_execution_id_idx" ON "projects_runtime_session_bindings"("tenant_id", "execution_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_runtime_session_bindings_tenant_id_external_sessio_key" ON "projects_runtime_session_bindings"("tenant_id", "external_session_id", "binding_generation");

-- CreateIndex
CREATE INDEX "projects_runtime_events_tenant_id_execution_id_occurred_at_idx" ON "projects_runtime_events"("tenant_id", "execution_id", "occurred_at");

-- CreateIndex
CREATE INDEX "projects_runtime_events_tenant_id_external_session_id_bindi_idx" ON "projects_runtime_events"("tenant_id", "external_session_id", "binding_generation", "occurred_at");

-- CreateIndex
CREATE INDEX "projects_runtime_events_tenant_id_observer_instance_id_occu_idx" ON "projects_runtime_events"("tenant_id", "observer_instance_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "projects_runtime_events_tenant_id_observer_instance_id_sour_key" ON "projects_runtime_events"("tenant_id", "observer_instance_id", "source_event_id");

-- CreateIndex
CREATE INDEX "projects_execution_turns_tenant_id_execution_id_started_at_idx" ON "projects_execution_turns"("tenant_id", "execution_id", "started_at");

-- CreateIndex
CREATE INDEX "projects_execution_turns_tenant_id_external_session_id_bind_idx" ON "projects_execution_turns"("tenant_id", "external_session_id", "binding_generation");

-- CreateIndex
CREATE INDEX "projects_execution_items_tenant_id_execution_id_started_at_idx" ON "projects_execution_items"("tenant_id", "execution_id", "started_at");

-- CreateIndex
CREATE INDEX "projects_execution_items_tenant_id_turn_id_idx" ON "projects_execution_items"("tenant_id", "turn_id");

-- CreateIndex
CREATE INDEX "projects_execution_items_tenant_id_external_session_id_nati_idx" ON "projects_execution_items"("tenant_id", "external_session_id", "native_item_id");

-- AddForeignKey
ALTER TABLE "projects_runtime_observer_instances" ADD CONSTRAINT "projects_runtime_observer_instances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_observer_credentials" ADD CONSTRAINT "projects_runtime_observer_credentials_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_observer_credentials" ADD CONSTRAINT "projects_runtime_observer_credentials_observer_instance_id_fkey" FOREIGN KEY ("observer_instance_id") REFERENCES "projects_runtime_observer_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_session_bindings" ADD CONSTRAINT "projects_runtime_session_bindings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_session_bindings" ADD CONSTRAINT "projects_runtime_session_bindings_observer_instance_id_fkey" FOREIGN KEY ("observer_instance_id") REFERENCES "projects_runtime_observer_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_events" ADD CONSTRAINT "projects_runtime_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_runtime_events" ADD CONSTRAINT "projects_runtime_events_observer_instance_id_fkey" FOREIGN KEY ("observer_instance_id") REFERENCES "projects_runtime_observer_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_execution_turns" ADD CONSTRAINT "projects_execution_turns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_execution_items" ADD CONSTRAINT "projects_execution_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_model_calls" ADD CONSTRAINT "projects_model_calls_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "projects_execution_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_execution_runtime_projections" ADD CONSTRAINT "projects_execution_runtime_projections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

