-- The rest: tenant-safe composite keys, covering indexes, and time-column index review (PROJ-139 Phase 3, subject 6 of 6)

-- Single-column parent links are replaced by (tenant_id, parent_id) keys
ALTER TABLE "projects_project_billing" DROP CONSTRAINT "projects_project_billing_project_id_fkey";
ALTER TABLE "projects_budgets" DROP CONSTRAINT "projects_budgets_project_id_fkey";
ALTER TABLE "projects_budgets" DROP CONSTRAINT "projects_budgets_goal_id_fkey";
ALTER TABLE "projects_rates" DROP CONSTRAINT "projects_rates_project_id_fkey";
ALTER TABLE "projects_project_baselines" DROP CONSTRAINT "projects_project_baselines_project_id_fkey";
ALTER TABLE "projects_project_baseline_items" DROP CONSTRAINT "projects_project_baseline_items_baseline_id_fkey";
ALTER TABLE "projects_project_baseline_items" DROP CONSTRAINT "projects_project_baseline_items_issue_id_fkey";
ALTER TABLE "projects_projects" DROP CONSTRAINT "projects_projects_default_work_item_type_id_fkey";

DROP INDEX "projects_runs_tenant_id_updated_at_idx";
DROP INDEX "projects_agent_transcripts_tenant_id_capture_status_updated_idx";
DROP INDEX "projects_agent_trace_artifacts_tenant_id_capture_status_upd_idx";
DROP INDEX "projects_project_dependencies_tenant_id_project_id_idx";
CREATE INDEX "projects_ai_model_organizations_organization_key_idx" ON "projects_ai_model_organizations"("organization_key");
CREATE INDEX "projects_ai_harnesses_provider_key_idx" ON "projects_ai_harnesses"("provider_key");
CREATE INDEX "projects_ai_routes_gateway_provider_key_idx" ON "projects_ai_routes"("gateway_provider_key");
CREATE INDEX "projects_ai_harness_routes_route_key_idx" ON "projects_ai_harness_routes"("route_key");
CREATE INDEX "projects_ai_provider_models_route_key_idx" ON "projects_ai_provider_models"("route_key");
CREATE INDEX "projects_ai_provider_models_source_key_idx" ON "projects_ai_provider_models"("source_key");
CREATE INDEX "projects_ai_model_aliases_tenant_id_idx" ON "projects_ai_model_aliases"("tenant_id");
CREATE INDEX "projects_ai_model_observations_resolved_model_id_idx" ON "projects_ai_model_observations"("resolved_model_id");
CREATE INDEX "projects_ai_model_observations_tenant_id_idx" ON "projects_ai_model_observations"("tenant_id");
CREATE INDEX "projects_ai_model_route_pricing_provider_key_idx" ON "projects_ai_model_route_pricing"("provider_key");
CREATE INDEX "projects_ai_model_route_pricing_route_key_idx" ON "projects_ai_model_route_pricing"("route_key");
CREATE INDEX "projects_ai_model_route_pricing_source_key_idx" ON "projects_ai_model_route_pricing"("source_key");
CREATE INDEX "projects_agent_transcripts_tenant_id_capture_status_idx" ON "projects_agent_transcripts"("tenant_id", "capture_status");
CREATE INDEX "projects_agent_trace_artifacts_tenant_id_capture_status_idx" ON "projects_agent_trace_artifacts"("tenant_id", "capture_status");
CREATE UNIQUE INDEX "projects_project_billing_tenant_id_project_id_key" ON "projects_project_billing"("tenant_id", "project_id");
CREATE INDEX "projects_budgets_tenant_id_goal_id_idx" ON "projects_budgets"("tenant_id", "goal_id");
CREATE INDEX "projects_initiatives_tenant_id_lead_team_id_idx" ON "projects_initiatives"("tenant_id", "lead_team_id");
CREATE INDEX "projects_local_memberships_userId_idx" ON "projects_local_memberships"("userId");
CREATE INDEX "projects_local_sessions_organizationId_idx" ON "projects_local_sessions"("organizationId");
CREATE UNIQUE INDEX "projects_project_baselines_tenant_id_id_key" ON "projects_project_baselines"("tenant_id", "id");
CREATE INDEX "projects_project_baseline_items_tenant_id_baseline_id_idx" ON "projects_project_baseline_items"("tenant_id", "baseline_id");
CREATE INDEX "projects_project_baseline_items_tenant_id_issue_id_idx" ON "projects_project_baseline_items"("tenant_id", "issue_id");
CREATE INDEX "projects_projects_tenant_id_default_work_item_type_id_idx" ON "projects_projects"("tenant_id", "default_work_item_type_id");
CREATE UNIQUE INDEX "projects_workflow_states_tenant_id_id_key" ON "projects_workflow_states"("tenant_id", "id");

-- ON DELETE SET NULL (column) clears only the parent column; Prisma cannot express it.
ALTER TABLE "projects_project_billing" ADD CONSTRAINT "projects_project_billing_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_budgets" ADD CONSTRAINT "projects_budgets_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_budgets" ADD CONSTRAINT "projects_budgets_tenant_id_goal_id_fkey" FOREIGN KEY ("tenant_id", "goal_id") REFERENCES "projects_goals"("tenant_id", "id") ON DELETE SET NULL ("goal_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_rates" ADD CONSTRAINT "projects_rates_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_baselines" ADD CONSTRAINT "projects_project_baselines_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_baseline_items" ADD CONSTRAINT "projects_project_baseline_items_tenant_id_baseline_id_fkey" FOREIGN KEY ("tenant_id", "baseline_id") REFERENCES "projects_project_baselines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_baseline_items" ADD CONSTRAINT "projects_project_baseline_items_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_projects" ADD CONSTRAINT "projects_projects_tenant_id_default_work_item_type_id_fkey" FOREIGN KEY ("tenant_id", "default_work_item_type_id") REFERENCES "projects_work_item_types"("tenant_id", "id") ON DELETE SET NULL ("default_work_item_type_id") ON UPDATE CASCADE NOT VALID;

ALTER TABLE "projects_project_billing" VALIDATE CONSTRAINT "projects_project_billing_tenant_id_project_id_fkey";
ALTER TABLE "projects_budgets" VALIDATE CONSTRAINT "projects_budgets_tenant_id_project_id_fkey";
ALTER TABLE "projects_budgets" VALIDATE CONSTRAINT "projects_budgets_tenant_id_goal_id_fkey";
ALTER TABLE "projects_rates" VALIDATE CONSTRAINT "projects_rates_tenant_id_project_id_fkey";
ALTER TABLE "projects_project_baselines" VALIDATE CONSTRAINT "projects_project_baselines_tenant_id_project_id_fkey";
ALTER TABLE "projects_project_baseline_items" VALIDATE CONSTRAINT "projects_project_baseline_items_tenant_id_baseline_id_fkey";
ALTER TABLE "projects_project_baseline_items" VALIDATE CONSTRAINT "projects_project_baseline_items_tenant_id_issue_id_fkey";
ALTER TABLE "projects_projects" VALIDATE CONSTRAINT "projects_projects_tenant_id_default_work_item_type_id_fkey";
