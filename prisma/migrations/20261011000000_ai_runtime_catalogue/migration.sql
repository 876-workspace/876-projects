-- AI Runtime Catalogue: organizations, richer model/harness metadata,
-- harness-model bindings, aliases, external refs, sync history,
-- observations, route pricing, execution snapshots, and execution usage.
--
-- All additions are additive: no column is dropped or renamed, no row is
-- rewritten, and historical executions keep resolving. Catalogue tables stay
-- global (no tenantId) except observations, which may be tenant-scoped so
-- private deployments never pollute the global registry.

-- Organizations / companies behind models, providers, and harnesses.
CREATE TABLE "projects_ai_organizations" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "type" TEXT NOT NULL DEFAULT 'company',
    "status" TEXT NOT NULL DEFAULT 'active',
    "website_url" TEXT,
    "documentation_url" TEXT,
    "description" TEXT,
    "country_code" TEXT,
    "logo_key" TEXT,
    "source_key" TEXT,
    "verification_status" TEXT NOT NULL DEFAULT 'unverified',
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_organizations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projects_ai_organizations_key_key" ON "projects_ai_organizations"("key");

-- Provider ownership links.
ALTER TABLE "projects_ai_providers" ADD COLUMN "organization_key" TEXT;
ALTER TABLE "projects_ai_providers" ADD COLUMN "website_url" TEXT;
ALTER TABLE "projects_ai_providers" ADD COLUMN "documentation_url" TEXT;
ALTER TABLE "projects_ai_providers" ADD CONSTRAINT "projects_ai_providers_organization_key_fkey"
    FOREIGN KEY ("organization_key") REFERENCES "projects_ai_organizations"("key") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_ai_providers_organization_key_idx" ON "projects_ai_providers"("organization_key");

-- Richer model identity: family, lifecycle, verification, capabilities.
ALTER TABLE "projects_ai_models" ADD COLUMN "family" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "upstream_model_id" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "canonical_model_id" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "developer_org_key" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "lifecycle" TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE "projects_ai_models" ADD COLUMN "record_class" TEXT NOT NULL DEFAULT 'canonical';
ALTER TABLE "projects_ai_models" ADD COLUMN "verification_status" TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE "projects_ai_models" ADD COLUMN "capabilities" JSONB;
ALTER TABLE "projects_ai_models" ADD COLUMN "context_window" INTEGER;
ALTER TABLE "projects_ai_models" ADD COLUMN "max_output_tokens" INTEGER;
ALTER TABLE "projects_ai_models" ADD COLUMN "released_at" BIGINT;
ALTER TABLE "projects_ai_models" ADD COLUMN "deprecated_at" BIGINT;
ALTER TABLE "projects_ai_models" ADD COLUMN "documentation_url" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "source_key" TEXT;
ALTER TABLE "projects_ai_models" ADD COLUMN "first_seen_at" BIGINT;
ALTER TABLE "projects_ai_models" ADD COLUMN "last_seen_at" BIGINT;
ALTER TABLE "projects_ai_models" ADD COLUMN "last_verified_at" BIGINT;
ALTER TABLE "projects_ai_models" ADD COLUMN "metadata" JSONB;
ALTER TABLE "projects_ai_models" ADD CONSTRAINT "projects_ai_models_developer_org_key_fkey"
    FOREIGN KEY ("developer_org_key") REFERENCES "projects_ai_organizations"("key") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_ai_models_developer_org_key_idx" ON "projects_ai_models"("developer_org_key");
CREATE INDEX "projects_ai_models_family_idx" ON "projects_ai_models"("family");
CREATE INDEX "projects_ai_models_lifecycle_idx" ON "projects_ai_models"("lifecycle");

-- Model <-> organization relationships (developer / owner / publisher / collaborator).
CREATE TABLE "projects_ai_model_organizations" (
    "id" TEXT NOT NULL,
    "model_key" TEXT NOT NULL,
    "organization_key" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'developer',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_model_organizations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_ai_model_organizations_model_key_fkey" FOREIGN KEY ("model_key") REFERENCES "projects_ai_models"("key") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "projects_ai_model_organizations_organization_key_fkey" FOREIGN KEY ("organization_key") REFERENCES "projects_ai_organizations"("key") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_ai_model_orgs_model_org_role_key"
    ON "projects_ai_model_organizations"("model_key", "organization_key", "role");

-- Richer harness identity: kind (incl. controller), status, steward.
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "kind" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'active';
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "organization_key" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "website_url" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "documentation_url" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "open_source" BOOLEAN;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "repository_url" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "discovery_adapter" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "verification_status" TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "source_key" TEXT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "first_seen_at" BIGINT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "last_seen_at" BIGINT;
ALTER TABLE "projects_ai_harnesses" ADD COLUMN "last_verified_at" BIGINT;
ALTER TABLE "projects_ai_harnesses" ADD CONSTRAINT "projects_ai_harnesses_organization_key_fkey"
    FOREIGN KEY ("organization_key") REFERENCES "projects_ai_organizations"("key") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_ai_harnesses_organization_key_idx" ON "projects_ai_harnesses"("organization_key");

-- Route classification.
ALTER TABLE "projects_ai_routes" ADD COLUMN "kind" TEXT;
ALTER TABLE "projects_ai_routes" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'active';

-- Harness + route + exposed model bindings with option descriptors.
CREATE TABLE "projects_ai_harness_models" (
    "id" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "model_key" TEXT NOT NULL,
    "route_key" TEXT,
    "raw_model_identifier" TEXT NOT NULL,
    "display_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "option_descriptors" JSONB NOT NULL DEFAULT '[]',
    "source_key" TEXT,
    "first_seen_at" BIGINT,
    "last_seen_at" BIGINT,
    "last_verified_at" BIGINT,
    "metadata" JSONB,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_harness_models_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_ai_harness_models_harness_key_fkey" FOREIGN KEY ("harness_key") REFERENCES "projects_ai_harnesses"("key") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "projects_ai_harness_models_model_key_fkey" FOREIGN KEY ("model_key") REFERENCES "projects_ai_models"("key") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_ai_harness_models_identity_key"
    ON "projects_ai_harness_models"("harness_key", "route_key", "raw_model_identifier");
CREATE INDEX "projects_ai_harness_models_model_key_idx" ON "projects_ai_harness_models"("model_key");

-- Global, harness-scoped, and tenant-scoped model aliases.
CREATE TABLE "projects_ai_model_aliases" (
    "id" TEXT NOT NULL,
    "model_key" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'global',
    "harness_key" TEXT,
    "route_key" TEXT,
    "source_key" TEXT,
    "created_at" BIGINT NOT NULL,
    "last_seen_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_model_aliases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_ai_model_aliases_model_key_fkey" FOREIGN KEY ("model_key") REFERENCES "projects_ai_models"("key") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_ai_aliases_scope_harness_route_alias_key"
    ON "projects_ai_model_aliases"("scope", "harness_key", "route_key", "alias");
CREATE INDEX "projects_ai_model_aliases_model_key_idx" ON "projects_ai_model_aliases"("model_key");
CREATE INDEX "projects_ai_model_aliases_alias_idx" ON "projects_ai_model_aliases"("alias");

-- External references from provider/aggregator/harness sources.
CREATE TABLE "projects_ai_catalog_external_refs" (
    "id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_key" TEXT NOT NULL,
    "source_key" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "external_url" TEXT,
    "first_seen_at" BIGINT NOT NULL,
    "last_seen_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_catalog_external_refs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projects_ai_ext_refs_entity_source_ext_key"
    ON "projects_ai_catalog_external_refs"("entity_type", "source_key", "external_id");
CREATE INDEX "projects_ai_catalog_external_refs_entity_type_entity_key_idx"
    ON "projects_ai_catalog_external_refs"("entity_type", "entity_key");

-- Discovery sources and sync-run history.
CREATE TABLE "projects_ai_catalog_sources" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "last_sync_at" BIGINT,
    "last_successful_sync_at" BIGINT,
    "metadata" JSONB,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_catalog_sources_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projects_ai_catalog_sources_key_key" ON "projects_ai_catalog_sources"("key");

CREATE TABLE "projects_ai_catalog_sync_runs" (
    "id" TEXT NOT NULL,
    "source_key" TEXT NOT NULL,
    "started_at" BIGINT NOT NULL,
    "completed_at" BIGINT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "entities_seen" INTEGER NOT NULL DEFAULT 0,
    "entities_created" INTEGER NOT NULL DEFAULT 0,
    "entities_updated" INTEGER NOT NULL DEFAULT 0,
    "aliases_added" INTEGER NOT NULL DEFAULT 0,
    "conflicts" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "error_summary" TEXT,

    CONSTRAINT "projects_ai_catalog_sync_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_ai_catalog_sync_runs_source_key_fkey" FOREIGN KEY ("source_key") REFERENCES "projects_ai_catalog_sources"("key") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_ai_catalog_sync_runs_source_key_started_at_idx"
    ON "projects_ai_catalog_sync_runs"("source_key", "started_at");

-- Observed unknown identifiers; reconciled retroactively, never blocking.
CREATE TABLE "projects_ai_model_observations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT,
    "raw_model_identifier" TEXT NOT NULL,
    "normalized_identifier" TEXT,
    "harness_key" TEXT,
    "route_key" TEXT,
    "reported_provider_key" TEXT,
    "first_seen_at" BIGINT NOT NULL,
    "last_seen_at" BIGINT NOT NULL,
    "occurrence_count" INTEGER NOT NULL DEFAULT 1,
    "resolved_model_id" TEXT,
    "resolved_model_key" TEXT,
    "resolution_status" TEXT NOT NULL DEFAULT 'unresolved',
    "metadata" JSONB,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_model_observations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_ai_model_observations_resolved_model_id_fkey" FOREIGN KEY ("resolved_model_id") REFERENCES "projects_ai_models"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_ai_observations_tenant_norm_harness_route_key"
    ON "projects_ai_model_observations"("tenant_id", "normalized_identifier", "harness_key", "route_key");
CREATE INDEX "projects_ai_model_observations_resolution_status_idx"
    ON "projects_ai_model_observations"("resolution_status");

-- Time-versioned pricing per model + route.
CREATE TABLE "projects_ai_model_route_pricing" (
    "id" TEXT NOT NULL,
    "model_key" TEXT NOT NULL,
    "route_key" TEXT NOT NULL,
    "provider_key" TEXT,
    "service_tier" TEXT,
    "input_per_million" DOUBLE PRECISION,
    "output_per_million" DOUBLE PRECISION,
    "cached_input_per_million" DOUBLE PRECISION,
    "cache_write_per_million" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "effective_from" BIGINT NOT NULL,
    "effective_to" BIGINT,
    "source_key" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_model_route_pricing_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_ai_pricing_model_route_from_idx"
    ON "projects_ai_model_route_pricing"("model_key", "route_key", "effective_from");

-- Immutable execution configuration snapshot + resolved reporting columns.
ALTER TABLE "projects_agent_executions" ADD COLUMN "runtime_configuration" JSONB;
ALTER TABLE "projects_agent_executions" ADD COLUMN "reasoning_canonical" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "canonical_model_key" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "model_family" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "model_developer_org_key" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "harness_org_key" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "controller_harness_key" TEXT;
CREATE INDEX "projects_agent_executions_tenant_id_canonical_model_key_idx"
    ON "projects_agent_executions"("tenant_id", "canonical_model_key");

-- Execution usage (tokens / latency / cost). Reported vs calculated cost
-- stay independent; the provider-reported figure is never overwritten.
CREATE TABLE "projects_agent_execution_usage" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "input_tokens" INTEGER,
    "cached_input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "reasoning_tokens" INTEGER,
    "cache_writes" INTEGER,
    "cache_reads" INTEGER,
    "request_count" INTEGER,
    "duration_ms" INTEGER,
    "reported_cost" DOUBLE PRECISION,
    "reported_currency" TEXT,
    "calculated_cost" DOUBLE PRECISION,
    "calculated_currency" TEXT,
    "metadata" JSONB,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_agent_execution_usage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_agent_execution_usage_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "projects_agent_execution_usage_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_agent_execution_usage_execution_id_key" ON "projects_agent_execution_usage"("execution_id");
