ALTER TABLE projects_project_development_policies
  ADD COLUMN close_policy TEXT NOT NULL DEFAULT 'on-run-complete';
ALTER TABLE projects_project_development_policies
  ADD CONSTRAINT projects_delivery_close_policy_check
  CHECK (close_policy IN ('on-run-complete', 'on-pr-merge', 'manual'));
