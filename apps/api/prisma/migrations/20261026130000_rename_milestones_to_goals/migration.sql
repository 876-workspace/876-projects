BEGIN;

-- Rename the Goal family and references. No aliases or compatibility objects.

ALTER TABLE "projects_milestones" RENAME TO "projects_goals";
ALTER TABLE "projects_milestone_sections" RENAME TO "projects_goal_sections";
ALTER TABLE "projects_milestone_acceptance_criteria" RENAME TO "projects_goal_acceptance_criteria";
ALTER TABLE "projects_milestone_dependencies" RENAME TO "projects_goal_dependencies";
ALTER TABLE "projects_milestone_comments" RENAME TO "projects_goal_comments";
ALTER TABLE "projects_milestone_events" RENAME TO "projects_goal_events";
ALTER TABLE "projects_milestone_custom_fields" RENAME TO "projects_goal_custom_fields";
ALTER TABLE "projects_milestone_custom_field_values" RENAME TO "projects_goal_custom_field_values";
ALTER TABLE "projects_milestone_reconciliation_mappings" RENAME TO "projects_goal_reconciliation_mappings";

-- Columns on Goals and on related entities.
ALTER TABLE "projects_goal_sections" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_goal_acceptance_criteria" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_goal_dependencies" RENAME COLUMN "predecessor_milestone_id" TO "predecessor_goal_id";
ALTER TABLE "projects_goal_dependencies" RENAME COLUMN "successor_milestone_id" TO "successor_goal_id";
ALTER TABLE "projects_goal_comments" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_goal_events" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_task_lists" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_goal_custom_field_values" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_run_tasks" RENAME COLUMN "milestone_key" TO "goal_key";
ALTER TABLE "projects_goal_reconciliation_mappings" RENAME COLUMN "legacy_milestone_id" TO "legacy_goal_id";
ALTER TABLE "projects_issues" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_attachment_links" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_time_entries" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_event_links" RENAME COLUMN "milestone_id" TO "goal_id";
ALTER TABLE "projects_budgets" RENAME COLUMN "milestone_id" TO "goal_id";

-- Prisma constraint and index names (including PostgreSQL name truncation).
ALTER TABLE "projects_goals" RENAME CONSTRAINT "projects_milestones_pkey" TO "projects_goals_pkey";
ALTER TABLE "projects_goals" RENAME CONSTRAINT "projects_milestones_tenant_id_fkey" TO "projects_goals_tenant_id_fkey";
ALTER TABLE "projects_goals" RENAME CONSTRAINT "projects_milestones_project_id_fkey" TO "projects_goals_project_id_fkey";
ALTER INDEX "projects_milestones_project_id_key_key" RENAME TO "projects_goals_project_id_key_key";
ALTER INDEX "projects_milestones_tenant_id_status_idx" RENAME TO "projects_goals_tenant_id_status_idx";
ALTER INDEX "projects_milestones_tenant_id_owner_user_id_idx" RENAME TO "projects_goals_tenant_id_owner_user_id_idx";
ALTER TABLE "projects_goal_sections" RENAME CONSTRAINT "projects_milestone_sections_pkey" TO "projects_goal_sections_pkey";
ALTER TABLE "projects_goal_sections" RENAME CONSTRAINT "projects_milestone_sections_tenant_id_fkey" TO "projects_goal_sections_tenant_id_fkey";
ALTER TABLE "projects_goal_sections" RENAME CONSTRAINT "projects_milestone_sections_milestone_id_fkey" TO "projects_goal_sections_goal_id_fkey";
ALTER INDEX "projects_milestone_sections_milestone_id_key_key" RENAME TO "projects_goal_sections_goal_id_key_key";
ALTER INDEX "projects_milestone_sections_tenant_id_milestone_id_position_idx" RENAME TO "projects_goal_sections_tenant_id_goal_id_position_idx";
ALTER TABLE "projects_goal_acceptance_criteria" RENAME CONSTRAINT "projects_milestone_acceptance_criteria_pkey" TO "projects_goal_acceptance_criteria_pkey";
ALTER TABLE "projects_goal_acceptance_criteria" RENAME CONSTRAINT "projects_milestone_acceptance_criteria_tenant_id_fkey" TO "projects_goal_acceptance_criteria_tenant_id_fkey";
ALTER TABLE "projects_goal_acceptance_criteria" RENAME CONSTRAINT "projects_milestone_acceptance_criteria_milestone_id_fkey" TO "projects_goal_acceptance_criteria_goal_id_fkey";
ALTER INDEX "projects_milestone_acceptance_criteria_tenant_id_milestone__idx" RENAME TO "projects_goal_acceptance_criteria_tenant_id_goal_id_positio_idx";
ALTER TABLE "projects_goal_dependencies" RENAME CONSTRAINT "projects_milestone_dependencies_pkey" TO "projects_goal_dependencies_pkey";
ALTER TABLE "projects_goal_dependencies" RENAME CONSTRAINT "projects_milestone_dependencies_tenant_id_fkey" TO "projects_goal_dependencies_tenant_id_fkey";
ALTER TABLE "projects_goal_dependencies" RENAME CONSTRAINT "projects_milestone_dependencies_predecessor_milestone_id_fkey" TO "projects_goal_dependencies_predecessor_goal_id_fkey";
ALTER TABLE "projects_goal_dependencies" RENAME CONSTRAINT "projects_milestone_dependencies_successor_milestone_id_fkey" TO "projects_goal_dependencies_successor_goal_id_fkey";
ALTER INDEX "projects_milestone_dep_tenant_pre_succ_key" RENAME TO "projects_goal_dep_tenant_pre_succ_key";
ALTER INDEX "projects_milestone_dep_tenant_pre_idx" RENAME TO "projects_goal_dep_tenant_pre_idx";
ALTER INDEX "projects_milestone_dep_tenant_succ_idx" RENAME TO "projects_goal_dep_tenant_succ_idx";
ALTER TABLE "projects_goal_comments" RENAME CONSTRAINT "projects_milestone_comments_pkey" TO "projects_goal_comments_pkey";
ALTER TABLE "projects_goal_comments" RENAME CONSTRAINT "projects_milestone_comments_tenant_id_fkey" TO "projects_goal_comments_tenant_id_fkey";
ALTER TABLE "projects_goal_comments" RENAME CONSTRAINT "projects_milestone_comments_milestone_id_fkey" TO "projects_goal_comments_goal_id_fkey";
ALTER INDEX "projects_milestone_comments_milestone_id_created_at_idx" RENAME TO "projects_goal_comments_goal_id_created_at_idx";
ALTER TABLE "projects_goal_events" RENAME CONSTRAINT "projects_milestone_events_pkey" TO "projects_goal_events_pkey";
ALTER TABLE "projects_goal_events" RENAME CONSTRAINT "projects_milestone_events_tenant_id_fkey" TO "projects_goal_events_tenant_id_fkey";
ALTER TABLE "projects_goal_events" RENAME CONSTRAINT "projects_milestone_events_milestone_id_fkey" TO "projects_goal_events_goal_id_fkey";
ALTER INDEX "projects_milestone_events_milestone_id_created_at_idx" RENAME TO "projects_goal_events_goal_id_created_at_idx";
ALTER TABLE "projects_task_lists" RENAME CONSTRAINT "projects_task_lists_milestone_id_fkey" TO "projects_task_lists_goal_id_fkey";
ALTER INDEX "projects_task_lists_milestone_id_idx" RENAME TO "projects_task_lists_goal_id_idx";
ALTER TABLE "projects_goal_custom_fields" RENAME CONSTRAINT "projects_milestone_custom_fields_pkey" TO "projects_goal_custom_fields_pkey";
ALTER TABLE "projects_goal_custom_fields" RENAME CONSTRAINT "projects_milestone_custom_fields_tenant_id_fkey" TO "projects_goal_custom_fields_tenant_id_fkey";
ALTER INDEX "projects_milestone_custom_fields_tenant_id_key_key" RENAME TO "projects_goal_custom_fields_tenant_id_key_key";
ALTER TABLE "projects_goal_custom_field_values" RENAME CONSTRAINT "projects_milestone_custom_field_values_pkey" TO "projects_goal_custom_field_values_pkey";
ALTER TABLE "projects_goal_custom_field_values" RENAME CONSTRAINT "projects_milestone_custom_field_values_tenant_id_fkey" TO "projects_goal_custom_field_values_tenant_id_fkey";
ALTER TABLE "projects_goal_custom_field_values" RENAME CONSTRAINT "projects_milestone_custom_field_values_milestone_id_fkey" TO "projects_goal_custom_field_values_goal_id_fkey";
ALTER TABLE "projects_goal_custom_field_values" RENAME CONSTRAINT "projects_milestone_custom_field_values_field_id_fkey" TO "projects_goal_custom_field_values_field_id_fkey";
ALTER INDEX "projects_milestone_custom_field_values_milestone_id_field_i_key" RENAME TO "projects_goal_custom_field_values_goal_id_field_id_key";
ALTER INDEX "projects_milestone_custom_field_values_tenant_id_field_id_idx" RENAME TO "projects_goal_custom_field_values_tenant_id_field_id_idx";
ALTER TABLE "projects_goal_reconciliation_mappings" RENAME CONSTRAINT "projects_milestone_reconciliation_mappings_pkey" TO "projects_goal_reconciliation_mappings_pkey";
ALTER TABLE "projects_goal_reconciliation_mappings" RENAME CONSTRAINT "projects_milestone_reconciliation_mappings_tenant_id_fkey" TO "projects_goal_reconciliation_mappings_tenant_id_fkey";
ALTER INDEX "projects_milestone_reconciliation_tenant_legacy_key" RENAME TO "projects_goal_reconciliation_tenant_legacy_key";
ALTER INDEX "projects_milestone_reconciliation_tenant_batch_status_idx" RENAME TO "projects_goal_reconciliation_tenant_batch_status_idx";
ALTER TABLE "projects_issues" RENAME CONSTRAINT "projects_issues_milestone_id_fkey" TO "projects_issues_goal_id_fkey";
ALTER INDEX "projects_issues_tenant_id_milestone_id_idx" RENAME TO "projects_issues_tenant_id_goal_id_idx";
ALTER TABLE "projects_time_entries" RENAME CONSTRAINT "projects_time_entries_milestone_id_fkey" TO "projects_time_entries_goal_id_fkey";
ALTER TABLE "projects_event_links" RENAME CONSTRAINT "projects_event_links_milestone_id_fkey" TO "projects_event_links_goal_id_fkey";
ALTER TABLE "projects_budgets" RENAME CONSTRAINT "projects_budgets_milestone_id_fkey" TO "projects_budgets_goal_id_fkey";

-- Budget scope checks contain the entity name as a stored value.
ALTER TABLE "projects_budgets" DROP CONSTRAINT "projects_budgets_scope_chk";
ALTER TABLE "projects_budgets" DROP CONSTRAINT "projects_budgets_scope_ref_chk";
ALTER TABLE "projects_budgets" ADD CONSTRAINT "projects_budgets_scope_chk" CHECK ("scope" IN ('project', 'goal', 'user'));
ALTER TABLE "projects_budgets" ADD CONSTRAINT "projects_budgets_scope_ref_chk" CHECK (
  ("scope" = 'project' AND "goal_id" IS NULL AND "user_id" IS NULL)
  OR ("scope" = 'goal' AND "goal_id" IS NOT NULL AND "user_id" IS NULL)
  OR ("scope" = 'user' AND "user_id" IS NOT NULL AND "goal_id" IS NULL)
);

COMMIT;
