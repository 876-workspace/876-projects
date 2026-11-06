-- Previously different providers could merge into one observation and overwrite
-- its provider hint. Historical raw values remain unchanged; the last recorded
-- provider is the only namespace that can be recovered for existing rows.
ALTER TABLE projects_ai_model_observations
  ADD COLUMN provider_identity TEXT NOT NULL DEFAULT '';
UPDATE projects_ai_model_observations
  SET provider_identity = COALESCE(reported_provider_key, '');
DROP INDEX projects_ai_observation_identity_key;
CREATE UNIQUE INDEX projects_ai_observation_identity_key
  ON projects_ai_model_observations
  (tenant_identity, normalized_identifier, harness_identity, route_identity, provider_identity);
