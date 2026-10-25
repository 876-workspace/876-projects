ALTER TABLE projects_docs_revisions ADD COLUMN publication_evidence JSONB;
ALTER TABLE projects_docs_error_annotations ADD COLUMN request_fingerprint TEXT;

-- Audit invalid legacy assertions before constraining future writes. Preserve
-- revisions, sections, merge SHAs and publication history; unverifiable labels
-- become explicitly unknown, not retroactively verified.
DO $$ DECLARE invalid_count BIGINT; BEGIN
  SELECT count(*) INTO invalid_count FROM projects_docs_revisions
  WHERE (publication_boundary='run-completion' AND run_id IS NULL)
     OR (publication_boundary IN ('local-commit','provider-merge') AND publication_revision IS NULL);
  RAISE NOTICE 'Legacy publication labels without required evidence: %', invalid_count;
END $$;
UPDATE projects_docs_revisions SET publication_boundary=NULL, publication_revision=NULL
WHERE (publication_boundary='run-completion' AND run_id IS NULL)
   OR (publication_boundary IN ('local-commit','provider-merge') AND publication_revision IS NULL);
ALTER TABLE projects_docs_revisions ADD CONSTRAINT docs_run_publication_requires_run
CHECK (publication_boundary IS DISTINCT FROM 'run-completion' OR run_id IS NOT NULL);
ALTER TABLE projects_docs_revisions ADD CONSTRAINT docs_commit_publication_requires_revision
CHECK (publication_boundary NOT IN ('local-commit','provider-merge') OR publication_revision IS NOT NULL);

CREATE TABLE projects_docs_area_sessions (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects_projects(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL, observation JSONB NOT NULL, fingerprint TEXT NOT NULL,
 topic TEXT NOT NULL, scope JSONB NOT NULL, orientation BOOLEAN NOT NULL DEFAULT false, created_at BIGINT NOT NULL
);
CREATE INDEX projects_docs_area_sessions_tenant_id_project_id_idx ON projects_docs_area_sessions(tenant_id,project_id);
CREATE TABLE projects_docs_publication_batches (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects_projects(id) ON DELETE CASCADE,
 batch_id TEXT NOT NULL, request_fingerprint TEXT NOT NULL, result JSONB NOT NULL, created_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX projects_docs_publication_batches_tenant_id_project_id_batch_id_key ON projects_docs_publication_batches(tenant_id,project_id,batch_id);
