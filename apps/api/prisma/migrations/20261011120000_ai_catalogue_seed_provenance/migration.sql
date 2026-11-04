ALTER TABLE projects_ai_organizations ADD COLUMN last_verified_at BIGINT;
ALTER TABLE projects_ai_providers ADD COLUMN source_key TEXT;
ALTER TABLE projects_ai_routes ADD COLUMN source_key TEXT;
