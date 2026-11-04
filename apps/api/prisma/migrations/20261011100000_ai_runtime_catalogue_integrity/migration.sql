BEGIN;

ALTER TABLE projects_ai_harness_models ADD COLUMN route_identity TEXT NOT NULL DEFAULT '';
UPDATE projects_ai_harness_models SET route_identity = COALESCE(route_key, '');

ALTER TABLE projects_ai_model_aliases
  ADD COLUMN tenant_id TEXT,
  ADD COLUMN tenant_identity TEXT NOT NULL DEFAULT '',
  ADD COLUMN harness_identity TEXT NOT NULL DEFAULT '',
  ADD COLUMN route_identity TEXT NOT NULL DEFAULT '';
UPDATE projects_ai_model_aliases SET harness_identity = COALESCE(harness_key, ''), route_identity = COALESCE(route_key, '');

-- Old tenant aliases have no recoverable owner. Fail rather than assign them
-- to a tenant or accidentally make them globally visible.
ALTER TABLE projects_ai_model_aliases ADD CONSTRAINT projects_ai_alias_scope_check CHECK (
  (scope = 'global' AND tenant_id IS NULL AND harness_key IS NULL AND route_key IS NULL) OR
  (scope = 'harness' AND tenant_id IS NULL AND harness_key IS NOT NULL) OR
  (scope = 'tenant' AND tenant_id IS NOT NULL AND (route_key IS NULL OR harness_key IS NOT NULL))
);
ALTER TABLE projects_ai_model_aliases ADD CONSTRAINT projects_ai_alias_identity_check CHECK (
  tenant_identity = COALESCE(tenant_id, '') AND
  harness_identity = COALESCE(harness_key, '') AND route_identity = COALESCE(route_key, '')
);
ALTER TABLE projects_ai_model_aliases ADD CONSTRAINT projects_ai_model_aliases_tenant_id_fkey
  FOREIGN KEY (tenant_id) REFERENCES projects_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE projects_ai_model_observations
  ADD COLUMN tenant_identity TEXT NOT NULL DEFAULT '',
  ADD COLUMN harness_identity TEXT NOT NULL DEFAULT '',
  ADD COLUMN route_identity TEXT NOT NULL DEFAULT '';
UPDATE projects_ai_model_observations SET
  tenant_identity = COALESCE(tenant_id, ''),
  harness_identity = COALESCE(harness_key, ''),
  route_identity = COALESCE(route_key, ''),
  normalized_identifier = COALESCE(normalized_identifier, btrim(raw_model_identifier));
ALTER TABLE projects_ai_model_observations ALTER COLUMN normalized_identifier SET NOT NULL;
ALTER TABLE projects_ai_model_observations ADD CONSTRAINT projects_ai_observation_identity_check CHECK (
  tenant_identity = COALESCE(tenant_id, '') AND
  harness_identity = COALESCE(harness_key, '') AND route_identity = COALESCE(route_key, '')
);
ALTER TABLE projects_ai_model_observations ADD CONSTRAINT projects_ai_model_observations_tenant_id_fkey
  FOREIGN KEY (tenant_id) REFERENCES projects_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE projects_ai_harness_models ADD CONSTRAINT projects_ai_harness_model_identity_check
  CHECK (route_identity = COALESCE(route_key, ''));

-- Ambiguous existing duplicates require explicit reconciliation. Unique index
-- creation rolls this migration back instead of discarding historical rows.
DROP INDEX projects_ai_observations_tenant_norm_harness_route_key;
DROP INDEX projects_ai_harness_models_identity_key;
DROP INDEX projects_ai_aliases_scope_harness_route_alias_key;
CREATE UNIQUE INDEX projects_ai_observation_identity_key ON projects_ai_model_observations
  (tenant_identity, normalized_identifier, harness_identity, route_identity);
CREATE UNIQUE INDEX projects_ai_alias_identity_key ON projects_ai_model_aliases
  (scope, tenant_identity, harness_identity, route_identity, alias);
CREATE UNIQUE INDEX projects_ai_harness_model_identity_key ON projects_ai_harness_models
  (harness_key, route_identity, raw_model_identifier);

COMMIT;
