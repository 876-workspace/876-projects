ALTER TABLE "projects_teams"
  ADD COLUMN "triage_owner_user_id" TEXT,
  ADD COLUMN "triage_rotation_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "projects_issue_triage" (
  "issue_id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "entered_at" BIGINT NOT NULL,
  "snoozed_until" BIGINT,
  "snoozed_by_user_id" TEXT,
  "woken_at" BIGINT,
  "resolved_at" BIGINT,
  "resolution" TEXT,
  CONSTRAINT "projects_issue_triage_pkey" PRIMARY KEY ("issue_id"),
  CONSTRAINT "projects_issue_triage_resolution_check" CHECK ("resolution" IS NULL OR "resolution" IN ('accepted', 'declined', 'duplicate')),
  CONSTRAINT "projects_issue_triage_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_issue_triage_tenant_id_team_id_resolved_at_idx" ON "projects_issue_triage"("tenant_id", "team_id", "resolved_at");
CREATE INDEX "projects_issue_triage_snoozed_until_woken_at_idx" ON "projects_issue_triage"("snoozed_until", "woken_at");
CREATE UNIQUE INDEX "projects_issue_triage_tenant_id_issue_id_key" ON "projects_issue_triage"("tenant_id", "issue_id");
