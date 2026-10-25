BEGIN;
ALTER TABLE projects_ai_models DROP COLUMN canonical_model_id;
ALTER TABLE projects_agent_execution_usage
  ALTER COLUMN reported_cost TYPE DECIMAL(18,8) USING reported_cost::numeric,
  ALTER COLUMN calculated_cost TYPE DECIMAL(18,8) USING calculated_cost::numeric;
ALTER TABLE projects_ai_model_route_pricing
  ALTER COLUMN input_per_million TYPE DECIMAL(18,8) USING input_per_million::numeric,
  ALTER COLUMN output_per_million TYPE DECIMAL(18,8) USING output_per_million::numeric,
  ALTER COLUMN cached_input_per_million TYPE DECIMAL(18,8) USING cached_input_per_million::numeric,
  ALTER COLUMN cache_write_per_million TYPE DECIMAL(18,8) USING cache_write_per_million::numeric,
  ADD CONSTRAINT projects_ai_pricing_interval_check CHECK (effective_to IS NULL OR effective_to > effective_from),
  ADD CONSTRAINT projects_ai_pricing_model_fkey FOREIGN KEY (model_key) REFERENCES projects_ai_models(key) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT projects_ai_pricing_route_fkey FOREIGN KEY (route_key) REFERENCES projects_ai_routes(key) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT projects_ai_pricing_provider_fkey FOREIGN KEY (provider_key) REFERENCES projects_ai_providers(key) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT projects_ai_pricing_source_fkey FOREIGN KEY (source_key) REFERENCES projects_ai_catalog_sources(key) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE projects_ai_model_route_pricing ADD CONSTRAINT projects_ai_pricing_no_overlap
  EXCLUDE USING gist (model_key WITH =, route_key WITH =, (COALESCE(provider_key, '')) WITH =,
    (COALESCE(service_tier, '')) WITH =, int8range(effective_from, effective_to, '[)') WITH &&);
CREATE UNIQUE INDEX projects_ai_model_primary_developer_key ON projects_ai_model_organizations(model_key)
  WHERE role = 'developer' AND is_primary;

CREATE TABLE projects_ai_provider_models (
  id TEXT PRIMARY KEY,
  provider_key TEXT NOT NULL REFERENCES projects_ai_providers(key) ON DELETE CASCADE ON UPDATE CASCADE,
  model_key TEXT NOT NULL REFERENCES projects_ai_models(key) ON DELETE CASCADE ON UPDATE CASCADE,
  route_key TEXT REFERENCES projects_ai_routes(key) ON DELETE CASCADE ON UPDATE CASCADE,
  route_identity TEXT NOT NULL DEFAULT '',
  raw_model_identifier TEXT NOT NULL,
  option_descriptors JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  source_key TEXT REFERENCES projects_ai_catalog_sources(key) ON DELETE RESTRICT ON UPDATE CASCADE,
  first_seen_at BIGINT,
  last_seen_at BIGINT,
  last_verified_at BIGINT,
  metadata JSONB,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  CONSTRAINT projects_ai_provider_model_identity_check CHECK (route_identity = COALESCE(route_key, ''))
);
CREATE UNIQUE INDEX projects_ai_provider_model_identity_key ON projects_ai_provider_models(provider_key, route_identity, raw_model_identifier);
CREATE INDEX projects_ai_provider_models_model_key_idx ON projects_ai_provider_models(model_key);
COMMIT;
