ALTER TABLE projects_docs_pages
  ADD COLUMN unit_kind TEXT,
  ADD COLUMN unit_key TEXT,
  ADD COLUMN source_anchors JSONB,
  ADD COLUMN unit_status TEXT CHECK (unit_status IN ('stub', 'draft', 'verified', 'stale'));
CREATE UNIQUE INDEX projects_docs_pages_unit_key ON projects_docs_pages (tenant_id, project_id, unit_key) WHERE unit_key IS NOT NULL;
ALTER TABLE projects_docs_project_configs
  ADD COLUMN profile JSONB,
  ADD COLUMN repo_writes BOOLEAN NOT NULL DEFAULT false;
