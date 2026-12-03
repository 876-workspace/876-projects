-- Per-machine and per-account harness model discovery in the AI Runtime Catalogue.
CREATE TABLE "projects_ai_discovered_harness_models" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "machine_id" TEXT NOT NULL,
  "harness_key" TEXT NOT NULL,
  "account_ref" TEXT NOT NULL,
  "raw_model_identifier" TEXT NOT NULL,
  "canonical_model_key" TEXT,
  "observation_id" TEXT,
  "source" TEXT NOT NULL DEFAULT 'probe',
  "harness_version" TEXT,
  "login_fingerprint" TEXT,
  "config_location" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "first_seen_at" BIGINT NOT NULL,
  "last_seen_at" BIGINT NOT NULL,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,

  CONSTRAINT "projects_ai_discovered_harness_models_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_ai_discovered_harness_models_source_check" CHECK ("source" IN ('probe', 'config', 'launch')),
  CONSTRAINT "projects_ai_discovered_harness_models_status_check" CHECK ("status" IN ('active', 'missing')),
  CONSTRAINT "projects_ai_discovered_harness_models_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_ai_discovered_harness_models_machine_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_ai_discovered_harness_model_identity_key"
  ON "projects_ai_discovered_harness_models"("tenant_id", "machine_id", "harness_key", "account_ref", "raw_model_identifier");

CREATE INDEX "projects_ai_discovered_harness_models_tenant_id_machine_id_harness_key_account_ref_idx"
  ON "projects_ai_discovered_harness_models"("tenant_id", "machine_id", "harness_key", "account_ref");

CREATE INDEX "projects_ai_discovered_harness_models_tenant_id_harness_key_raw_model_identifier_idx"
  ON "projects_ai_discovered_harness_models"("tenant_id", "harness_key", "raw_model_identifier");

CREATE INDEX "projects_ai_discovered_harness_models_tenant_id_canonical_model_key_idx"
  ON "projects_ai_discovered_harness_models"("tenant_id", "canonical_model_key");

CREATE INDEX "projects_ai_discovered_harness_models_tenant_id_account_ref_idx"
  ON "projects_ai_discovered_harness_models"("tenant_id", "account_ref");

CREATE INDEX "projects_ai_discovered_harness_models_tenant_id_status_idx"
  ON "projects_ai_discovered_harness_models"("tenant_id", "status");
