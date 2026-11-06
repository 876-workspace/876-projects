CREATE INDEX "projects_implementation_runs_tenant_id_updated_at_idx"
  ON "projects_implementation_runs" ("tenant_id", "updated_at");
CREATE INDEX "projects_implementation_runs_tenant_id_wait_expected_until_idx"
  ON "projects_implementation_runs" ("tenant_id", "wait_expected_until");
