CREATE TABLE "projects_team_issue_template_defaults" (
  "tenant_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "member_template_id" TEXT,
  "non_member_template_id" TEXT,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_team_issue_template_defaults_pkey" PRIMARY KEY ("tenant_id", "team_id"),
  CONSTRAINT "projects_team_issue_template_defaults_team_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
