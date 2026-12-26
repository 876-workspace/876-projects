CREATE TABLE projects_reminder_offsets (
  reminder_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('issue','goal','event')),
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 525600),
  paused BOOLEAN NOT NULL DEFAULT false,
  pending BOOLEAN NOT NULL DEFAULT false,
  revision INTEGER NOT NULL DEFAULT 0,
  retry_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX projects_reminder_offsets_tenant_id_target_kind_target_id_idx
  ON projects_reminder_offsets(tenant_id, target_kind, target_id);
CREATE INDEX projects_reminder_offsets_pending_retry_at_idx
  ON projects_reminder_offsets(pending, retry_at);

-- Capture every writer, including bulk edits and soft deletes, in the target transaction.
CREATE FUNCTION projects_queue_reminder_offsets() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE projects_reminder_offsets
     SET pending = true, revision = revision + 1, retry_at = CURRENT_TIMESTAMP
   WHERE tenant_id = OLD.tenant_id AND target_kind = TG_ARGV[0]
     AND target_id = (to_jsonb(OLD) ->> TG_ARGV[1]);
  RETURN NULL;
END;
$$;
CREATE TRIGGER issue_reminder_date AFTER UPDATE OF due_date, deleted_at OR DELETE ON projects_issues
  FOR EACH ROW EXECUTE FUNCTION projects_queue_reminder_offsets('issue', 'id');
CREATE TRIGGER goal_reminder_date AFTER UPDATE OF target_date, deleted_at OR DELETE ON projects_goals
  FOR EACH ROW EXECUTE FUNCTION projects_queue_reminder_offsets('goal', 'id');
CREATE TRIGGER event_reminder_date AFTER UPDATE OR DELETE ON projects_event_links
  FOR EACH ROW EXECUTE FUNCTION projects_queue_reminder_offsets('event', 'event_id');
