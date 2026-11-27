-- Phase 4: the old drift between the migration history and the schema
-- (phase 3 report, 158 lines). After this migration
-- `prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema`
-- is empty.
--
-- 1. Eleven tenant foreign keys whose history differs from the schema are
--    re-created with the schema's definition and name (added NOT VALID, then
--    validated).
-- 2. Three indexes the schema no longer declares are dropped.
-- 3. Five constraints and 23 indexes get Prisma's default names (the old names
--    were truncated by hand or written before the schema named them).

-- 1. Tenant foreign keys
ALTER TABLE "projects_activity_events" DROP CONSTRAINT IF EXISTS "projects_activity_events_tenant_id_fkey";
ALTER TABLE "projects_docs_page_teamspaces" DROP CONSTRAINT IF EXISTS "projects_docs_page_teamspaces_page_fkey";
ALTER TABLE "projects_docs_page_teamspaces" DROP CONSTRAINT IF EXISTS "projects_docs_page_teamspaces_teamspace_fkey";
ALTER TABLE "projects_docs_publication_batches" DROP CONSTRAINT IF EXISTS "projects_docs_publication_batches_tenant_id_fkey";
ALTER TABLE "projects_docs_teamspace_group_bindings" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_group_bindings_teamspace_fkey";
ALTER TABLE "projects_docs_teamspace_memberships" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_memberships_teamspace_fkey";
ALTER TABLE "projects_docs_teamspace_team_bindings" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_team_bindings_team_fkey";
ALTER TABLE "projects_docs_teamspace_team_bindings" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_team_bindings_teamspace_fkey";
ALTER TABLE "projects_docs_teamspaces" DROP CONSTRAINT IF EXISTS "projects_docs_teamspaces_tenant_fkey";
ALTER TABLE "projects_issue_sequences" DROP CONSTRAINT IF EXISTS "projects_issue_sequences_tenant_id_fkey";
ALTER TABLE "projects_project_sources" DROP CONSTRAINT IF EXISTS "projects_project_sources_tenant_id_fkey";

ALTER TABLE "projects_docs_publication_batches" ADD CONSTRAINT "projects_docs_publication_batches_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_publication_batches" VALIDATE CONSTRAINT "projects_docs_publication_batches_tenant_id_fkey";
ALTER TABLE "projects_docs_teamspaces" ADD CONSTRAINT "projects_docs_teamspaces_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_teamspaces" VALIDATE CONSTRAINT "projects_docs_teamspaces_tenant_id_fkey";
ALTER TABLE "projects_docs_teamspace_memberships" ADD CONSTRAINT "projects_docs_teamspace_memberships_tenant_id_teamspace_id_fkey"
  FOREIGN KEY ("tenant_id", "teamspace_id") REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_teamspace_memberships" VALIDATE CONSTRAINT "projects_docs_teamspace_memberships_tenant_id_teamspace_id_fkey";
ALTER TABLE "projects_docs_teamspace_group_bindings" ADD CONSTRAINT "projects_docs_teamspace_group_bindings_tenant_id_teamspace_fkey"
  FOREIGN KEY ("tenant_id", "teamspace_id") REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_teamspace_group_bindings" VALIDATE CONSTRAINT "projects_docs_teamspace_group_bindings_tenant_id_teamspace_fkey";
ALTER TABLE "projects_docs_teamspace_team_bindings" ADD CONSTRAINT "projects_docs_teamspace_team_bindings_tenant_id_teamspace__fkey"
  FOREIGN KEY ("tenant_id", "teamspace_id") REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_teamspace_team_bindings" VALIDATE CONSTRAINT "projects_docs_teamspace_team_bindings_tenant_id_teamspace__fkey";
ALTER TABLE "projects_docs_teamspace_team_bindings" ADD CONSTRAINT "projects_docs_teamspace_team_bindings_tenant_id_team_id_fkey"
  FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_teamspace_team_bindings" VALIDATE CONSTRAINT "projects_docs_teamspace_team_bindings_tenant_id_team_id_fkey";
ALTER TABLE "projects_docs_page_teamspaces" ADD CONSTRAINT "projects_docs_page_teamspaces_tenant_id_page_id_fkey"
  FOREIGN KEY ("tenant_id", "page_id") REFERENCES "projects_docs_pages"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_page_teamspaces" VALIDATE CONSTRAINT "projects_docs_page_teamspaces_tenant_id_page_id_fkey";
ALTER TABLE "projects_docs_page_teamspaces" ADD CONSTRAINT "projects_docs_page_teamspaces_tenant_id_teamspace_id_fkey"
  FOREIGN KEY ("tenant_id", "teamspace_id") REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_docs_page_teamspaces" VALIDATE CONSTRAINT "projects_docs_page_teamspaces_tenant_id_teamspace_id_fkey";
ALTER TABLE "projects_issue_sequences" ADD CONSTRAINT "projects_issue_sequences_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_issue_sequences" VALIDATE CONSTRAINT "projects_issue_sequences_tenant_id_fkey";
ALTER TABLE "projects_activity_events" ADD CONSTRAINT "projects_activity_events_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_activity_events" VALIDATE CONSTRAINT "projects_activity_events_tenant_id_fkey";
ALTER TABLE "projects_project_sources" ADD CONSTRAINT "projects_project_sources_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_sources" VALIDATE CONSTRAINT "projects_project_sources_tenant_id_fkey";

-- 2. Indexes the schema no longer declares
DROP INDEX IF EXISTS "projects_iclients_org_idx";
DROP INDEX IF EXISTS "projects_time_entries_tenant_approval_start_idx";
DROP INDEX IF EXISTS "projects_timesheets_tenant_user_status_idx";

-- 3. Default names
ALTER TABLE "projects_agent_limit_snapshots" RENAME CONSTRAINT "projects_agent_limit_snapshots_tenant_id_observed_on_machine_id" TO "projects_agent_limit_snapshots_tenant_id_observed_on_machi_fkey";
ALTER TABLE "projects_cycles" RENAME CONSTRAINT "projects_cycles_team_fkey" TO "projects_cycles_tenant_id_team_id_fkey";
ALTER TABLE "projects_project_dependencies" RENAME CONSTRAINT "projects_project_dependencies_tenant_id_blocked_by_project_id_f" TO "projects_project_dependencies_tenant_id_blocked_by_project_fkey";
ALTER TABLE "projects_team_cycle_settings" RENAME CONSTRAINT "projects_team_cycle_settings_team_fkey" TO "projects_team_cycle_settings_tenant_id_team_id_fkey";
ALTER TABLE "projects_team_issue_template_defaults" RENAME CONSTRAINT "projects_team_issue_template_defaults_team_fkey" TO "projects_team_issue_template_defaults_tenant_id_team_id_fkey";
ALTER INDEX "projects_agent_limit_snapshots_tenant_id_harness_key_obser_idx" RENAME TO "projects_agent_limit_snapshots_tenant_id_harness_key_observ_idx";
ALTER INDEX "projects_daemon_commands_tenant_id_machine_id_status_expires_at" RENAME TO "projects_daemon_commands_tenant_id_machine_id_status_expire_idx";
ALTER INDEX "projects_daemon_commands_tenant_id_requested_by_execution_id_id" RENAME TO "projects_daemon_commands_tenant_id_requested_by_execution_i_idx";
ALTER INDEX "projects_decision_references_decision_id_target_type_target_id_" RENAME TO "projects_decision_references_decision_id_target_type_target_key";
ALTER INDEX "projects_decision_references_tenant_id_target_type_target_id_id" RENAME TO "projects_decision_references_tenant_id_target_type_target_i_idx";
ALTER INDEX "projects_docs_page_teamspaces_navigation_idx" RENAME TO "projects_docs_page_teamspaces_tenant_id_teamspace_id_page_i_idx";
ALTER INDEX "projects_docs_requirement_resolutions_tenant_id_run_id_requirem" RENAME TO "projects_docs_requirement_resolutions_tenant_id_run_id_requ_key";
ALTER INDEX "projects_docs_teamspace_group_bindings_group_status_idx" RENAME TO "projects_docs_teamspace_group_bindings_tenant_id_org_group__idx";
ALTER INDEX "projects_docs_teamspace_group_bindings_scope_key" RENAME TO "projects_docs_teamspace_group_bindings_tenant_id_teamspace__key";
ALTER INDEX "projects_docs_teamspace_membership_sources_membership_source_ke" RENAME TO "projects_docs_teamspace_membership_sources_teamspace_member_key";
ALTER INDEX "projects_docs_teamspace_membership_sources_source_idx" RENAME TO "projects_docs_teamspace_membership_sources_source_type_sour_idx";
ALTER INDEX "projects_docs_teamspace_memberships_teamspace_id_membership_id_" RENAME TO "projects_docs_teamspace_memberships_teamspace_id_membership_key";
ALTER INDEX "projects_docs_teamspace_memberships_tenant_membership_status_id" RENAME TO "projects_docs_teamspace_memberships_tenant_id_membership_id_idx";
ALTER INDEX "projects_docs_teamspace_team_bindings_scope_key" RENAME TO "projects_docs_teamspace_team_bindings_teamspace_id_team_id_key";
ALTER INDEX "projects_docs_teamspace_team_bindings_team_status_idx" RENAME TO "projects_docs_teamspace_team_bindings_tenant_id_team_id_sta_idx";
ALTER INDEX "projects_docs_teamspaces_tenant_status_name_idx" RENAME TO "projects_docs_teamspaces_tenant_id_status_name_idx";
ALTER INDEX "projects_execution_notices_tenant_id_recipient_execution_id_see" RENAME TO "projects_execution_notices_tenant_id_recipient_execution_id_idx";
ALTER INDEX "projects_execution_runtime_bindings_runtime_status_heartbeat_at" RENAME TO "projects_execution_runtime_bindings_runtime_status_heartbea_idx";
ALTER INDEX "projects_github_smart_commit_executions_tenant_id_commit_sha_is" RENAME TO "projects_github_smart_commit_executions_tenant_id_commit_sh_key";
ALTER INDEX "projects_github_team_new_claims_tenant_id_repository_id_pull_re" RENAME TO "projects_github_team_new_claims_tenant_id_repository_id_pul_key";
ALTER INDEX "projects_plan_associations_plan_id_target_type_target_id_relati" RENAME TO "projects_plan_associations_plan_id_target_type_target_id_re_key";
ALTER INDEX "projects_plan_associations_tenant_id_project_id_target_type_tar" RENAME TO "projects_plan_associations_tenant_id_project_id_target_type_idx";
ALTER INDEX "projects_project_dependencies_tenant_id_blocked_by_project_id_i" RENAME TO "projects_project_dependencies_tenant_id_blocked_by_project__idx";
