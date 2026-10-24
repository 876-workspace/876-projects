-- Team issue numbers are allocated independently. Keep the project index for
-- lookups, but permit distinct Team identifiers to use the same numeric suffix.
DROP INDEX "projects_issues_project_id_number_key";
CREATE INDEX "projects_issues_project_id_number_idx"
  ON "projects_issues"("project_id", "number");
