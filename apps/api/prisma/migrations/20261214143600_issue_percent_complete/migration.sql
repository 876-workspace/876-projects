ALTER TABLE "projects_issues"
  ADD COLUMN "percent_complete" INTEGER,
  ADD CONSTRAINT "projects_issues_percent_complete_bounds"
    CHECK ("percent_complete" BETWEEN 0 AND 100);
