ALTER TABLE projects_operation_locks ADD COLUMN acquired_at BIGINT NOT NULL DEFAULT 0;

CREATE TABLE projects_repository_release_merges (
  tenant_id TEXT NOT NULL,
  repository_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  queued_at BIGINT NOT NULL DEFAULT floor(extract(epoch from statement_timestamp()))::bigint,
  queued_by_execution_id TEXT NOT NULL,
  shipped_tag TEXT,
  shipped_at BIGINT,
  deployment_id TEXT,
  PRIMARY KEY (tenant_id, repository_id, number),
  CONSTRAINT release_merges_repo_fkey FOREIGN KEY (tenant_id, repository_id) REFERENCES projects_repositories (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT release_merges_pull_request_fkey FOREIGN KEY (tenant_id, repository_id, number)
    REFERENCES code_pull_requests (tenant_id, repository_id, number) ON DELETE CASCADE
);

CREATE INDEX projects_repository_release_merges_pending_idx
  ON projects_repository_release_merges (tenant_id, repository_id, shipped_at, number);
