-- What the machine reports and confirms about a session, and the id the agent
-- tool gives each to-do.
ALTER TABLE "projects_executions"
  ADD COLUMN "todo_source" TEXT,
  ADD COLUMN "todos_fingerprint" TEXT,
  ADD COLUMN "todos_confirmed_at" BIGINT,
  ADD COLUMN "activity_confirmed_at" BIGINT,
  ADD COLUMN "state_unreadable" TEXT,
  ADD CONSTRAINT "projects_executions_todo_source_check"
    CHECK ("todo_source" IN ('tool', 'hand'));

ALTER TABLE "projects_run_tasks" ADD COLUMN "native_key" TEXT;

CREATE UNIQUE INDEX "projects_run_tasks_assignee_native_key_key"
  ON "projects_run_tasks"("tenant_id", "assigned_execution_id", "native_key")
  WHERE "native_key" IS NOT NULL;

-- The fingerprint says that the stored list is the one the machine sent. Many
-- writers change to-dos, so the table itself forgets it on any other change,
-- and the machine then sends its list again. The writer of the tool's list
-- stores the new fingerprint after its last to-do, in the same transaction.
CREATE FUNCTION "projects_forget_todos_fingerprint"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_executions" SET "todos_fingerprint" = NULL
  WHERE "todos_fingerprint" IS NOT NULL
    AND "id" IN (
      CASE WHEN TG_OP <> 'INSERT' THEN OLD."assigned_execution_id" END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW."assigned_execution_id" END);
  RETURN NULL;
END $$;

CREATE TRIGGER "projects_run_tasks_forget_fingerprint_on_change"
  AFTER UPDATE ON "projects_run_tasks" FOR EACH ROW
  WHEN (ROW(OLD."title", OLD."status", OLD."position", OLD."native_key",
      OLD."assigned_execution_id")
    IS DISTINCT FROM ROW(NEW."title", NEW."status", NEW."position",
      NEW."native_key", NEW."assigned_execution_id"))
  EXECUTE FUNCTION "projects_forget_todos_fingerprint"();

CREATE TRIGGER "projects_run_tasks_forget_fingerprint"
  AFTER INSERT OR DELETE ON "projects_run_tasks" FOR EACH ROW
  EXECUTE FUNCTION "projects_forget_todos_fingerprint"();
