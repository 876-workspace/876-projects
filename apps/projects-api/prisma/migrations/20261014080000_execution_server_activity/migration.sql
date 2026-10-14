ALTER TABLE projects_executions ADD COLUMN last_server_activity_at BIGINT;
CREATE INDEX projects_executions_server_activity_idx
  ON projects_executions (tenant_id, last_server_activity_at)
  WHERE last_server_activity_at IS NOT NULL;
