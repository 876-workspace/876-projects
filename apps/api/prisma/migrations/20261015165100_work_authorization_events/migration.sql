CREATE TABLE "projects_work_authorization_events" (
  "id" TEXT PRIMARY KEY,
  "sequence" BIGSERIAL NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "session_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "source_ref" TEXT NOT NULL,
  "occurred_at" BIGINT NOT NULL,
  "authorized_actions" TEXT[] NOT NULL,
  "revokes" TEXT[] NOT NULL,
  "prohibitions" TEXT[] NOT NULL,
  "lift_prohibitions" TEXT[] NOT NULL,
  "evidence_quote" TEXT NOT NULL,
  "source" TEXT NOT NULL
);
CREATE UNIQUE INDEX "work_authorization_event_source" ON "projects_work_authorization_events" ("tenant_id", "session_id", "source_ref");
CREATE INDEX "work_authorization_event_scope" ON "projects_work_authorization_events" ("tenant_id", "session_id", "issue_id", "occurred_at");
