ALTER TABLE projects_projects ADD COLUMN manual_identity JSONB;
ALTER TABLE projects_projects ADD COLUMN detected_identity JSONB;
ALTER TABLE projects_projects ADD COLUMN identity_observation JSONB;
ALTER TABLE projects_project_repositories ADD COLUMN root_path TEXT NOT NULL DEFAULT '';

-- Explicit owner-approved initial identity; subsequent manual choices win.
UPDATE projects_projects
SET manual_identity = '{"projectType":"application","iconKey":"layers"}'::jsonb
WHERE id = 'prj_0be596516b1c41ee9b161a833bcaad41' AND manual_identity IS NULL;
