-- Null is opt-out; the migration does not enable any Team.
ALTER TABLE "projects_teams" ADD COLUMN "issue_archive_retention_days" INTEGER;
ALTER TABLE "projects_teams"
  ADD CONSTRAINT "projects_teams_issue_archive_retention_days_check"
    CHECK ("issue_archive_retention_days" IS NULL OR "issue_archive_retention_days" BETWEEN 7 AND 730);
