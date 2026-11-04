-- Issues are durable attention records. RunTask remains an execution concept.
ALTER TABLE projects_tenants ADD COLUMN issue_prefix TEXT NOT NULL DEFAULT 'ISS';
ALTER TABLE projects_issues ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE projects_issues ADD COLUMN archived_at BIGINT;
ALTER TABLE projects_issues ADD COLUMN creator_actor_type TEXT NOT NULL DEFAULT 'system';
ALTER TABLE projects_issues ADD COLUMN creator_actor_id TEXT;
UPDATE projects_issues SET creator_actor_type = 'user', creator_actor_id = creator_user_id
WHERE creator_user_id IS NOT NULL;

CREATE TABLE projects_issue_sequences (
  tenant_id TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE,
  prefix TEXT NOT NULL,
  next_number INTEGER NOT NULL DEFAULT 1 CHECK (next_number > 0),
  PRIMARY KEY (tenant_id, prefix)
);
-- MAX is used only once to import existing allocations, never to allocate a number.
INSERT INTO projects_issue_sequences (tenant_id, prefix, next_number)
SELECT tenant_id, prefix, MAX(next_number) FROM (
  SELECT tenant_id, regexp_replace(identifier, '-[0-9]+$', '') AS prefix, number + 1 AS next_number
  FROM projects_issues
  UNION ALL
  SELECT tenant_id, key, next_issue_number FROM projects_projects
) allocations GROUP BY tenant_id, prefix;

-- Existing workspaces receive missing basic states. Existing names/defaults survive.
INSERT INTO projects_workflow_states
  (id, tenant_id, key, name, category, color, is_default, position, created_at, updated_at)
SELECT 'wfs_issue_' || md5(t.id || ':' || s.key), t.id, s.key, s.name, s.category,
  s.color, false, s.position, t.created_at, t.updated_at
FROM projects_tenants t CROSS JOIN (VALUES
  ('backlog', 'Backlog', 'backlog', '#6b7280', 0),
  ('todo', 'Todo', 'unstarted', '#64748b', 1),
  ('in-progress', 'In Progress', 'started', '#2563eb', 2),
  ('done', 'Done', 'completed', '#16a34a', 4),
  ('canceled', 'Canceled', 'canceled', '#6b7280', 5)
) AS s(key, name, category, color, position)
ON CONFLICT (tenant_id, key) DO NOTHING;
UPDATE projects_workflow_states s SET is_default = true WHERE s.key = 'todo'
AND NOT EXISTS (SELECT 1 FROM projects_workflow_states d WHERE d.tenant_id = s.tenant_id AND d.is_default AND d.archived_at IS NULL);
-- Preserve any legacy status keys instead of silently changing their meaning.
INSERT INTO projects_workflow_states
  (id, tenant_id, key, name, category, color, is_default, position, created_at, updated_at)
SELECT 'wfs_issue_' || md5(i.tenant_id || ':' || i.status), i.tenant_id, i.status, i.status,
  'backlog', '#6b7280', false, 100, MIN(i.created_at), MAX(i.updated_at)
FROM projects_issues i GROUP BY i.tenant_id, i.status
ON CONFLICT (tenant_id, key) DO NOTHING;
UPDATE projects_issues i SET workflow_state_id = s.id
FROM projects_workflow_states s WHERE s.tenant_id = i.tenant_id AND s.key = i.status;
ALTER TABLE projects_issues ALTER COLUMN workflow_state_id SET NOT NULL;
UPDATE projects_issues i SET
  completed_at = CASE WHEN s.category = 'completed' THEN COALESCE(i.completed_at, i.updated_at) ELSE NULL END,
  canceled_at = CASE WHEN s.category = 'canceled' THEN COALESCE(i.canceled_at, i.updated_at) ELSE NULL END
FROM projects_workflow_states s WHERE s.id = i.workflow_state_id;
ALTER TABLE projects_issues ADD CONSTRAINT projects_issue_terminal_timestamps_valid CHECK (completed_at IS NULL OR canceled_at IS NULL);

-- Membership is external (Core/Workspace); the Issue domain validates users.
ALTER TABLE projects_issues ADD CONSTRAINT projects_issue_title_nonempty CHECK (length(trim(title)) > 0);
ALTER TABLE projects_issues ADD CONSTRAINT projects_issue_priority_valid CHECK (priority IN ('none','urgent','high','medium','low'));
ALTER TABLE projects_issues ADD CONSTRAINT projects_issue_creator_valid CHECK (
  creator_actor_type IN ('user','agent','system') AND
  (creator_actor_type <> 'user' OR (creator_user_id IS NOT NULL AND creator_actor_id = creator_user_id))
);
ALTER TABLE projects_workflow_states ADD CONSTRAINT projects_issue_status_category_valid
CHECK (category IN ('backlog','unstarted','started','completed','canceled'));
CREATE UNIQUE INDEX projects_projects_id_tenant_id_key ON projects_projects(id, tenant_id);
CREATE UNIQUE INDEX projects_workflow_states_id_tenant_id_key ON projects_workflow_states(id, tenant_id);
CREATE UNIQUE INDEX projects_issues_id_tenant_id_key ON projects_issues(id, tenant_id);
ALTER TABLE projects_issues DROP CONSTRAINT projects_issues_project_id_fkey;
ALTER TABLE projects_issues ADD CONSTRAINT projects_issues_project_id_tenant_id_fkey
FOREIGN KEY (project_id, tenant_id) REFERENCES projects_projects(id, tenant_id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE projects_issues DROP CONSTRAINT projects_issues_workflow_state_id_fkey;
ALTER TABLE projects_issues ADD CONSTRAINT projects_issues_workflow_state_id_tenant_id_fkey
FOREIGN KEY (workflow_state_id, tenant_id) REFERENCES projects_workflow_states(id, tenant_id) ON DELETE RESTRICT ON UPDATE CASCADE;
-- Moving two records from different prefixes into one project must remain possible.
DROP INDEX projects_issues_project_id_number_key;
CREATE INDEX projects_issues_tenant_id_archived_at_updated_at_idx ON projects_issues(tenant_id, archived_at, updated_at);
CREATE INDEX projects_issues_project_id_archived_at_updated_at_idx ON projects_issues(project_id, archived_at, updated_at);
CREATE INDEX projects_issues_assignee_user_id_archived_at_updated_at_idx ON projects_issues(assignee_user_id, archived_at, updated_at);
CREATE INDEX projects_issues_workflow_state_id_archived_at_idx ON projects_issues(workflow_state_id, archived_at);
CREATE INDEX projects_issues_creator_user_id_archived_at_idx ON projects_issues(creator_user_id, archived_at);

ALTER TABLE projects_issue_events ADD COLUMN ordinal BIGSERIAL UNIQUE;
ALTER TABLE projects_issue_events ADD COLUMN actor_type TEXT NOT NULL DEFAULT 'system';
ALTER TABLE projects_issue_events ADD COLUMN actor_id TEXT;
UPDATE projects_issue_events SET actor_type = CASE WHEN actor_user_id LIKE 'automation:%' THEN 'system' ELSE 'user' END,
  actor_id = actor_user_id WHERE actor_user_id IS NOT NULL;
CREATE TABLE projects_activity_events (
  ordinal BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user','agent','system')),
  actor_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  metadata JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  CHECK (actor_type <> 'user' OR actor_id IS NOT NULL)
);
CREATE INDEX projects_activity_entity_cursor_idx ON projects_activity_events(tenant_id, entity_type, entity_id, created_at, id);
INSERT INTO projects_activity_events (id, tenant_id, actor_type, actor_id, entity_type, entity_id, event_type, metadata, created_at)
SELECT id, tenant_id, actor_type, actor_id, 'issue', issue_id,
  'issue.' || replace(CASE type WHEN 'assigned' THEN 'assignee-changed' WHEN 'unassigned' THEN 'assignee-changed' ELSE type END, '-', '_'),
  jsonb_build_object('from', from_value, 'to', to_value), created_at
FROM projects_issue_events ORDER BY created_at, ordinal;

CREATE FUNCTION projects_issue_identity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.identifier IS DISTINCT FROM OLD.identifier OR NEW.number IS DISTINCT FROM OLD.number OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'Issue identity is permanent' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER projects_issue_identity_immutable BEFORE UPDATE ON projects_issues
FOR EACH ROW EXECUTE FUNCTION projects_issue_identity_immutable();
