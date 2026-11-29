ALTER TABLE projects_projects ADD COLUMN manual_identity JSONB;
ALTER TABLE projects_projects ADD COLUMN detected_identity JSONB;
ALTER TABLE projects_projects ADD COLUMN identity_observation JSONB;
ALTER TABLE projects_project_repositories ADD COLUMN root_path TEXT NOT NULL DEFAULT '';

