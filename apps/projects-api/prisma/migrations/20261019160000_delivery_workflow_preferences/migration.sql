ALTER TABLE projects_project_development_policies
  ADD COLUMN started_state_id TEXT,
  ADD COLUMN completed_state_id TEXT;

ALTER TABLE projects_project_development_policies
  DROP CONSTRAINT projects_delivery_close_policy_check;
ALTER TABLE projects_project_development_policies
  ADD CONSTRAINT projects_delivery_close_policy_check
  CHECK (close_policy IN ('on-run-complete', 'manual'));
