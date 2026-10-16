CREATE TABLE projects_runtime_admission_evidence (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, execution_id TEXT NOT NULL,
  observer_id TEXT NOT NULL, observer_incarnation TEXT NOT NULL,
  revision INTEGER NOT NULL, facts JSONB NOT NULL, received_at BIGINT NOT NULL,
  UNIQUE (tenant_id, execution_id, observer_incarnation, revision)
);
CREATE INDEX projects_runtime_admission_evidence_execution_idx
  ON projects_runtime_admission_evidence (tenant_id, execution_id, received_at);
CREATE TABLE projects_runtime_admission_segments (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, execution_id TEXT NOT NULL,
  observer_incarnation TEXT NOT NULL, guard_generation TEXT NOT NULL,
  state TEXT NOT NULL, level TEXT NOT NULL, reason_code TEXT,
  started_at BIGINT NOT NULL, covered_until BIGINT NOT NULL, ended_at BIGINT,
  bypass_detected BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX projects_runtime_admission_segments_execution_idx
  ON projects_runtime_admission_segments (tenant_id, execution_id, started_at);
CREATE UNIQUE INDEX projects_runtime_admission_segments_open_idx
  ON projects_runtime_admission_segments (tenant_id, execution_id) WHERE ended_at IS NULL;
CREATE TABLE projects_runtime_harness_certifications (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, harness_key TEXT NOT NULL,
  exact_version TEXT NOT NULL, record JSONB NOT NULL, published_at BIGINT NOT NULL,
  UNIQUE (tenant_id, harness_key, exact_version)
);
ALTER TABLE projects_runtime_session_bindings
  ADD COLUMN host_identity TEXT, ADD COLUMN harness_version TEXT;
CREATE TABLE projects_runtime_commit_attestations (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, project_id TEXT NOT NULL,
  commit_sha TEXT NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL, created_at BIGINT NOT NULL,
  UNIQUE (tenant_id, project_id, commit_sha)
);
CREATE TABLE projects_runtime_commit_provenance (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, project_id TEXT NOT NULL,
  commit_sha TEXT NOT NULL, execution_id TEXT NOT NULL, segment_id TEXT NOT NULL,
  committed_at BIGINT NOT NULL, verified_at BIGINT NOT NULL,
  UNIQUE (tenant_id, project_id, commit_sha)
);
