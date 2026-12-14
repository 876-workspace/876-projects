CREATE TABLE "projects_team_issue_auto_close_policies" (
  "tenant_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "days" INTEGER,
  "eligible_state_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "destination_state_id" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_team_issue_auto_close_policies_pkey" PRIMARY KEY ("tenant_id", "team_id"),
  CONSTRAINT "projects_team_issue_auto_close_policy_state_check" CHECK (
    ("days" IS NULL AND cardinality("eligible_state_ids") = 0 AND "destination_state_id" IS NULL)
    OR ("days" IS NOT NULL AND "days" BETWEEN 14 AND 730
        AND cardinality("eligible_state_ids") BETWEEN 1 AND 30 AND "destination_state_id" IS NOT NULL)
  ),
  CONSTRAINT "projects_team_issue_auto_close_policy_team_fkey"
    FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams" ("tenant_id", "id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
