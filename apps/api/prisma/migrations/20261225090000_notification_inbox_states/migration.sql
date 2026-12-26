-- Additive only: nullable columns, one index, and a backfill of the new columns.
ALTER TABLE "projects_notifications"
  ADD COLUMN "archived_at" BIGINT,
  ADD COLUMN "snoozed_until" BIGINT,
  ADD COLUMN "reason" TEXT,
  ADD COLUMN "actor_type" TEXT,
  ADD COLUMN "actor_id" TEXT,
  ADD COLUMN "group_key" TEXT;

CREATE INDEX "projects_notifications_inbox_idx"
  ON "projects_notifications" ("tenant_id", "user_id", "archived_at", "created_at");

UPDATE "projects_notifications"
SET "reason" = CASE "kind"
  WHEN 'mention' THEN 'mention'
  WHEN 'code.review-requested' THEN 'review-requested'
  WHEN 'code.changes-requested' THEN 'status-on-followed'
  WHEN 'code.checks-failed' THEN 'status-on-followed'
  WHEN 'code.merged' THEN 'status-on-followed'
  WHEN 'update_reminder' THEN 'due-soon'
  WHEN 'project_updates_digest' THEN 'status-on-followed'
  WHEN 'automation' THEN 'automation'
  WHEN 'triage' THEN 'triage'
  ELSE 'system'
END
WHERE "reason" IS NULL;

UPDATE "projects_notifications"
SET "group_key" = "subject_type" || ':' || "subject_id"
WHERE "group_key" IS NULL AND "subject_type" IS NOT NULL AND "subject_id" IS NOT NULL;

ALTER TABLE "projects_notifications"
  ADD CONSTRAINT "projects_notifications_actor_type_check"
  CHECK ("actor_type" IS NULL OR "actor_type" IN ('user', 'agent', 'automation'));
