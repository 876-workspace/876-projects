-- One spelling for a canceled session: `canceled`, as the delivery code has it.
UPDATE "projects_executions"
SET "status" = CASE "status" WHEN 'cancelled' THEN 'canceled' ELSE "status" END,
  "session_outcome" = CASE "session_outcome" WHEN 'cancelled' THEN 'canceled' ELSE "session_outcome" END
WHERE "status" = 'cancelled' OR "session_outcome" = 'cancelled';

ALTER TABLE "projects_executions" DROP CONSTRAINT IF EXISTS "projects_executions_status_check";
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_status_check" CHECK (
  "status" IN ('queued', 'running', 'completed', 'failed', 'canceled', 'quota-exhausted', 'killed', 'interrupted')
);
