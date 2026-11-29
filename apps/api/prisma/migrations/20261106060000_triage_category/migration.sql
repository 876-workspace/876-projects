ALTER TABLE projects_workflow_states DROP CONSTRAINT projects_issue_status_category_valid;
ALTER TABLE projects_workflow_states ADD CONSTRAINT projects_issue_status_category_valid
  CHECK (category IN ('triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'));

ALTER TABLE projects_teams ADD COLUMN triage_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN triage_api_enabled BOOLEAN NOT NULL DEFAULT false;
