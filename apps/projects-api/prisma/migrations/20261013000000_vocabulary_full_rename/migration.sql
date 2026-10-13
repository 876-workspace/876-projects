BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

-- Full vocabulary rename (PROJ-661): Goal/Milestone/Plan/Step/Execution/Report.
-- BREAKING: no backward compatibility. Renames tables, columns, indexes and
-- stored values. WorkItemType keys `epic`/`initiative` merge into `goal`.
-- Constraint and index names are aligned with the modern Prisma schema.

-- 1. Milestone family tables
ALTER TABLE "projects_phase_reconciliation_mappings" RENAME TO "projects_milestone_reconciliation_mappings";

-- 2. Run family tables
ALTER TABLE "projects_implementation_runs" RENAME TO "projects_runs";
ALTER TABLE "projects_implementation_steps" RENAME TO "projects_run_steps";
ALTER TABLE "projects_implementation_tasks" RENAME TO "projects_run_tasks";
ALTER TABLE "projects_implementation_task_attempts" RENAME TO "projects_run_task_attempts";
ALTER TABLE "projects_implementation_task_sync_links" RENAME TO "projects_run_task_sync_links";
ALTER TABLE "projects_implementation_task_sync_states" RENAME TO "projects_run_task_sync_states";
ALTER TABLE "projects_implementation_briefs" RENAME TO "projects_briefs";
ALTER TABLE "projects_implementation_dependencies" RENAME TO "projects_run_dependencies";
ALTER TABLE "projects_implementation_decisions" RENAME TO "projects_decisions";
ALTER TABLE "projects_implementation_run_plan_adoptions" RENAME TO "projects_run_plan_adoptions";

-- 3. Execution family tables
ALTER TABLE "projects_agent_executions" RENAME TO "projects_executions";
ALTER TABLE "projects_agent_execution_usage" RENAME TO "projects_execution_usage";
ALTER TABLE "projects_agent_execution_reports" RENAME TO "projects_execution_reports";
ALTER TABLE "projects_verification_checks" RENAME TO "projects_verifications";

-- 4. Existing milestone tables and milestone_id references remain canonical.

-- 5. Other renamed columns
ALTER TABLE "projects_run_tasks" RENAME COLUMN "phase_key" TO "milestone_key";
ALTER TABLE "projects_cycles" RENAME COLUMN "goal" TO "focus";
ALTER TABLE "projects_run_steps" RENAME COLUMN "goal_markdown" TO "objective_markdown";
ALTER TABLE "projects_briefs" RENAME COLUMN "goal" TO "objective";
ALTER TABLE "projects_runs" RENAME COLUMN "outcome" TO "result";
ALTER TABLE "projects_execution_reports" RENAME COLUMN "outcome" TO "result";
ALTER TABLE "projects_executions" RENAME COLUMN "report_outcome" TO "report_result";
ALTER TABLE "projects_wiki_pages" RENAME COLUMN "implementation_run_id" TO "run_id";
ALTER TABLE "projects_wiki_pages" RENAME COLUMN "implementation_plan_status" TO "plan_status";
ALTER TABLE "projects_wiki_pages" RENAME COLUMN "implementation_plan_source_ref" TO "plan_source_ref";
ALTER TABLE "projects_wiki_pages" RENAME COLUMN "implementation_plan_summary" TO "plan_summary";
ALTER TABLE "work_item_development_links" RENAME COLUMN "implementation_run_id" TO "run_id";
ALTER TABLE "work_item_development_links" RENAME COLUMN "agent_execution_id" TO "execution_id";

-- 6. Custom-named indexes/constraints
ALTER INDEX "projects_phase_reconciliation_tenant_legacy_key" RENAME TO "projects_milestone_reconciliation_tenant_legacy_key";
ALTER INDEX "projects_phase_reconciliation_tenant_batch_status_idx" RENAME TO "projects_milestone_reconciliation_tenant_batch_status_idx";
ALTER INDEX "projects_task_attempt_number_key" RENAME TO "projects_run_task_attempt_number_key";
ALTER INDEX "projects_task_sync_session_provider_list_external_key" RENAME TO "projects_run_task_sync_session_provider_list_external_key";
ALTER INDEX "projects_implementation_task_sync_states_session_provider_list_" RENAME TO "projects_run_task_sync_states_session_provider_list_";

-- 7. Merge parent-type keys, preferring an existing modern Goal row.
-- Preserve customized names and repoint every relational reference before deletion.
CREATE TEMP TABLE vocabulary_goal_merge ON COMMIT DROP AS
WITH survivors AS (
  SELECT DISTINCT ON (tenant_id) tenant_id, id
  FROM projects_work_item_types
  WHERE key IN ('goal', 'epic', 'initiative')
  ORDER BY tenant_id, CASE key WHEN 'goal' THEN 0 WHEN 'epic' THEN 1 ELSE 2 END, id
)
SELECT retired.id AS retired_id, survivor.id AS survivor_id, retired.is_default AS retired_default
FROM projects_work_item_types retired
JOIN survivors survivor USING (tenant_id)
WHERE retired.key IN ('goal', 'epic', 'initiative') AND retired.id <> survivor.id;

UPDATE projects_issues target SET work_item_type_id = mapping.survivor_id
FROM vocabulary_goal_merge mapping WHERE target.work_item_type_id = mapping.retired_id;
UPDATE projects_projects target SET default_work_item_type_id = mapping.survivor_id
FROM vocabulary_goal_merge mapping WHERE target.default_work_item_type_id = mapping.retired_id;
INSERT INTO projects_custom_fields_on_types (field_id, type_id)
SELECT target.field_id, mapping.survivor_id
FROM projects_custom_fields_on_types target
JOIN vocabulary_goal_merge mapping ON target.type_id = mapping.retired_id
ON CONFLICT (field_id, type_id) DO NOTHING;
DELETE FROM projects_custom_fields_on_types target
USING vocabulary_goal_merge mapping WHERE target.type_id = mapping.retired_id;
UPDATE projects_layouts target SET work_item_type_id = mapping.survivor_id
FROM vocabulary_goal_merge mapping WHERE target.work_item_type_id = mapping.retired_id;
DELETE FROM projects_work_item_types target
USING vocabulary_goal_merge mapping WHERE target.id = mapping.retired_id;
UPDATE projects_work_item_types
SET key = 'goal', name = CASE WHEN name IN ('Epic', 'Initiative') THEN 'Goal' ELSE name END
WHERE key IN ('epic', 'initiative');
UPDATE projects_work_item_types survivor SET is_default = true
WHERE EXISTS (SELECT 1 FROM vocabulary_goal_merge mapping
  WHERE mapping.survivor_id = survivor.id AND mapping.retired_default);

-- 8. Stored string-literal vocabulary values
-- Replace checks before changing populated rows. Prisma does not represent these
-- database-owned constraints, so a schema diff alone cannot detect their drift.
ALTER TABLE projects_followers DROP CONSTRAINT projects_followers_subject_chk;
ALTER TABLE projects_custom_module_links DROP CONSTRAINT projects_cmodl_target_chk;
ALTER TABLE projects_project_billing DROP CONSTRAINT projects_project_billing_method_chk;
ALTER TABLE projects_wiki_plan_metadata DROP CONSTRAINT projects_wiki_plan_metadata_kind_check;
ALTER TABLE projects_wiki_page_associations DROP CONSTRAINT projects_wiki_page_associations_target_type_check;
UPDATE "projects_followers" SET "subject_type" = 'milestone' WHERE "subject_type" = 'phase';
UPDATE "projects_layouts" SET "entity" = 'milestone' WHERE "entity" = 'phase';
UPDATE "projects_custom_module_links" SET "target_type" = 'milestone' WHERE "target_type" = 'phase';
UPDATE "projects_project_billing" SET "billing_method" = 'milestone-based' WHERE "billing_method" = 'phase-based';

-- 9. Structured planning and execution metadata; authored text stays verbatim.
UPDATE projects_run_steps SET kind = CASE kind WHEN 'phase' THEN 'group' ELSE 'gate' END
WHERE kind IN ('phase', 'outcome');
UPDATE projects_wiki_pages SET kind = 'issue-plan' WHERE kind = 'implementation-plan';
DROP INDEX projects_wiki_pages_one_active_issue_plan_key;
CREATE UNIQUE INDEX projects_wiki_pages_one_active_issue_plan_key
ON projects_wiki_pages (tenant_id, issue_id)
WHERE kind = 'issue-plan' AND plan_status = 'active' AND deleted_at IS NULL;
UPDATE projects_wiki_plan_metadata SET kind = 'milestone-plan' WHERE kind = 'phase-plan';
UPDATE projects_wiki_page_associations SET target_type = 'milestone' WHERE target_type = 'phase';
UPDATE projects_software_entity_links SET subject_type = 'milestone' WHERE subject_type = 'phase';
ALTER TABLE projects_followers ADD CONSTRAINT projects_followers_subject_chk
  CHECK (subject_type IN ('project', 'milestone', 'work-item'));
ALTER TABLE projects_custom_module_links ADD CONSTRAINT projects_cmodl_target_chk
  CHECK (target_type IN ('record', 'work-item', 'project', 'milestone'));
ALTER TABLE projects_project_billing ADD CONSTRAINT projects_project_billing_method_chk
  CHECK (billing_method IN ('non-billable', 'fixed-fee', 'time-and-materials', 'hourly', 'milestone-based'));
ALTER TABLE projects_wiki_plan_metadata ADD CONSTRAINT projects_wiki_plan_metadata_kind_check
  CHECK (kind IN ('exploration', 'project', 'milestone-plan'));
ALTER TABLE projects_wiki_page_associations ADD CONSTRAINT projects_wiki_page_associations_target_type_check
  CHECK (target_type IN ('project', 'milestone', 'issue', 'run', 'software-entity', 'capture'));
UPDATE projects_project_development_policies
SET work_item_roles = (work_item_roles - 'epic' - 'initiative') ||
  CASE WHEN work_item_roles ? 'goal' THEN '{}'::jsonb
       WHEN work_item_roles ? 'epic' THEN jsonb_build_object('goal', work_item_roles->'epic')
       ELSE jsonb_build_object('goal', work_item_roles->'initiative') END
WHERE work_item_roles ? 'epic' OR work_item_roles ? 'initiative';
UPDATE projects_project_development_policies
SET work_item_roles = jsonb_set(work_item_roles, '{goal}', '"goal"'::jsonb)
WHERE work_item_roles->>'goal' IN ('epic', 'initiative');

-- 10. Align renamed constraints and indexes with the canonical schema.
ALTER TABLE "projects_briefs" RENAME CONSTRAINT "projects_implementation_briefs_pkey" TO "projects_briefs_pkey";
ALTER TABLE "projects_decisions" RENAME CONSTRAINT "projects_implementation_decisions_pkey" TO "projects_decisions_pkey";
ALTER TABLE "projects_execution_reports" RENAME CONSTRAINT "projects_agent_execution_reports_pkey" TO "projects_execution_reports_pkey";
ALTER TABLE "projects_execution_usage" RENAME CONSTRAINT "projects_agent_execution_usage_pkey" TO "projects_execution_usage_pkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_pkey" TO "projects_executions_pkey";
ALTER TABLE "projects_milestone_reconciliation_mappings" RENAME CONSTRAINT "projects_phase_reconciliation_mappings_pkey" TO "projects_milestone_reconciliation_mappings_pkey";
ALTER TABLE "projects_run_dependencies" RENAME CONSTRAINT "projects_implementation_dependencies_pkey" TO "projects_run_dependencies_pkey";
ALTER TABLE "projects_run_plan_adoptions" RENAME CONSTRAINT "projects_implementation_run_plan_adoptions_pkey" TO "projects_run_plan_adoptions_pkey";
ALTER TABLE "projects_run_steps" RENAME CONSTRAINT "projects_implementation_steps_pkey" TO "projects_run_steps_pkey";
ALTER TABLE "projects_run_task_attempts" RENAME CONSTRAINT "projects_implementation_task_attempts_pkey" TO "projects_run_task_attempts_pkey";
ALTER TABLE "projects_run_task_sync_links" RENAME CONSTRAINT "projects_implementation_task_sync_links_pkey" TO "projects_run_task_sync_links_pkey";
ALTER TABLE "projects_run_task_sync_states" RENAME CONSTRAINT "projects_implementation_task_sync_states_pkey" TO "projects_run_task_sync_states_pkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_pkey" TO "projects_run_tasks_pkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_implementation_runs_pkey" TO "projects_runs_pkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_pkey" TO "projects_verifications_pkey";
ALTER TABLE "projects_briefs" RENAME CONSTRAINT "projects_implementation_briefs_predecessor_brief_id_fkey" TO "projects_briefs_predecessor_brief_id_fkey";
ALTER TABLE "projects_briefs" RENAME CONSTRAINT "projects_implementation_briefs_run_fk" TO "projects_briefs_run_id_fkey";
ALTER TABLE "projects_briefs" RENAME CONSTRAINT "projects_implementation_briefs_step_fk" TO "projects_briefs_step_id_fkey";
ALTER TABLE "projects_briefs" RENAME CONSTRAINT "projects_implementation_briefs_tenant_fk" TO "projects_briefs_tenant_id_fkey";
ALTER TABLE "projects_decisions" RENAME CONSTRAINT "projects_implementation_decisions_run_fk" TO "projects_decisions_run_id_fkey";
ALTER TABLE "projects_decisions" RENAME CONSTRAINT "projects_implementation_decisions_step_fk" TO "projects_decisions_step_id_fkey";
ALTER TABLE "projects_decisions" RENAME CONSTRAINT "projects_implementation_decisions_supersede_fk" TO "projects_decisions_superseded_by_id_fkey";
ALTER TABLE "projects_decisions" RENAME CONSTRAINT "projects_implementation_decisions_tenant_fk" TO "projects_decisions_tenant_id_fkey";
ALTER TABLE "projects_execution_reports" RENAME CONSTRAINT "projects_agent_execution_reports_execution_id_fkey" TO "projects_execution_reports_execution_id_fkey";
ALTER TABLE "projects_execution_reports" RENAME CONSTRAINT "projects_agent_execution_reports_supersedes_report_id_fkey" TO "projects_execution_reports_supersedes_report_id_fkey";
ALTER TABLE "projects_execution_reports" RENAME CONSTRAINT "projects_agent_execution_reports_tenant_id_fkey" TO "projects_execution_reports_tenant_id_fkey";
ALTER TABLE "projects_execution_usage" RENAME CONSTRAINT "projects_agent_execution_usage_execution_id_fkey" TO "projects_execution_usage_execution_id_fkey";
ALTER TABLE "projects_execution_usage" RENAME CONSTRAINT "projects_agent_execution_usage_tenant_id_fkey" TO "projects_execution_usage_tenant_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_brief_fk" TO "projects_executions_brief_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_harness_session_id_fkey" TO "projects_executions_harness_session_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_parent_fk" TO "projects_executions_parent_execution_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_run_fk" TO "projects_executions_run_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_step_fk" TO "projects_executions_step_id_fkey";
ALTER TABLE "projects_executions" RENAME CONSTRAINT "projects_agent_executions_tenant_fk" TO "projects_executions_tenant_id_fkey";
ALTER TABLE "projects_milestone_reconciliation_mappings" RENAME CONSTRAINT "projects_phase_reconciliation_mappings_tenant_id_fkey" TO "projects_milestone_reconciliation_mappings_tenant_id_fkey";
ALTER TABLE "projects_run_dependencies" RENAME CONSTRAINT "projects_implementation_dependencies_run_fk" TO "projects_run_dependencies_run_id_fkey";
ALTER TABLE "projects_run_dependencies" RENAME CONSTRAINT "projects_implementation_dependencies_tenant_fk" TO "projects_run_dependencies_tenant_id_fkey";
ALTER TABLE "projects_run_plan_adoptions" RENAME CONSTRAINT "projects_implementation_run_plan_adoptions_run_id_fkey" TO "projects_run_plan_adoptions_run_id_fkey";
ALTER TABLE "projects_run_plan_adoptions" RENAME CONSTRAINT "projects_implementation_run_plan_adoptions_tenant_id_fkey" TO "projects_run_plan_adoptions_tenant_id_fkey";
ALTER TABLE "projects_run_steps" RENAME CONSTRAINT "projects_implementation_steps_run_fk" TO "projects_run_steps_run_id_fkey";
ALTER TABLE "projects_run_steps" RENAME CONSTRAINT "projects_implementation_steps_tenant_fk" TO "projects_run_steps_tenant_id_fkey";
ALTER TABLE "projects_run_task_attempts" RENAME CONSTRAINT "projects_implementation_task_attempts_execution_fkey" TO "projects_run_task_attempts_execution_id_fkey";
ALTER TABLE "projects_run_task_attempts" RENAME CONSTRAINT "projects_implementation_task_attempts_run_fkey" TO "projects_run_task_attempts_run_id_fkey";
ALTER TABLE "projects_run_task_attempts" RENAME CONSTRAINT "projects_implementation_task_attempts_task_fkey" TO "projects_run_task_attempts_task_id_fkey";
ALTER TABLE "projects_run_task_attempts" RENAME CONSTRAINT "projects_implementation_task_attempts_tenant_fkey" TO "projects_run_task_attempts_tenant_id_fkey";
ALTER TABLE "projects_run_task_sync_links" RENAME CONSTRAINT "projects_implementation_task_sync_links_session_fkey" TO "projects_run_task_sync_links_harness_session_id_fkey";
ALTER TABLE "projects_run_task_sync_links" RENAME CONSTRAINT "projects_implementation_task_sync_links_task_fkey" TO "projects_run_task_sync_links_task_id_fkey";
ALTER TABLE "projects_run_task_sync_links" RENAME CONSTRAINT "projects_implementation_task_sync_links_tenant_fkey" TO "projects_run_task_sync_links_tenant_id_fkey";
ALTER TABLE "projects_run_task_sync_states" RENAME CONSTRAINT "projects_implementation_task_sync_states_run_fkey" TO "projects_run_task_sync_states_run_id_fkey";
ALTER TABLE "projects_run_task_sync_states" RENAME CONSTRAINT "projects_implementation_task_sync_states_session_fkey" TO "projects_run_task_sync_states_harness_session_id_fkey";
ALTER TABLE "projects_run_task_sync_states" RENAME CONSTRAINT "projects_implementation_task_sync_states_tenant_fkey" TO "projects_run_task_sync_states_tenant_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_assigned_execution_id_fkey" TO "projects_run_tasks_assigned_execution_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_created_by_execution_id_fkey" TO "projects_run_tasks_created_by_execution_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_issue_fkey" TO "projects_run_tasks_issue_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_parent_fkey" TO "projects_run_tasks_parent_task_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_plan_page_id_fkey" TO "projects_run_tasks_plan_page_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_project_fkey" TO "projects_run_tasks_project_id_fkey";
ALTER TABLE "projects_run_tasks" RENAME CONSTRAINT "projects_implementation_tasks_tenant_fkey" TO "projects_run_tasks_tenant_id_fkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_implementation_runs_harness_session_fkey" TO "projects_runs_harness_session_id_fkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_implementation_runs_issue_fk" TO "projects_runs_issue_id_fkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_implementation_runs_project_fk" TO "projects_runs_project_id_fkey";
ALTER TABLE "projects_runs" RENAME CONSTRAINT "projects_implementation_runs_tenant_fk" TO "projects_runs_tenant_id_fkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_brief_fk" TO "projects_verifications_brief_id_fkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_execution_fk" TO "projects_verifications_execution_id_fkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_run_fk" TO "projects_verifications_run_id_fkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_step_fk" TO "projects_verifications_step_id_fkey";
ALTER TABLE "projects_verifications" RENAME CONSTRAINT "projects_verification_checks_tenant_fk" TO "projects_verifications_tenant_id_fkey";
ALTER TABLE "work_item_development_links" RENAME CONSTRAINT "work_item_development_links_agent_execution_id_fkey" TO "work_item_development_links_execution_id_fkey";
ALTER INDEX "projects_implementation_briefs_run_key_key" RENAME TO "projects_briefs_run_id_key_key";
ALTER INDEX "projects_implementation_briefs_tenant_id_author_execution_id_id" RENAME TO "projects_briefs_tenant_id_author_execution_id_idx";
ALTER INDEX "projects_implementation_briefs_tenant_id_predecessor_brief_id_i" RENAME TO "projects_briefs_tenant_id_predecessor_brief_id_idx";
ALTER INDEX "projects_implementation_briefs_tenant_run_idx" RENAME TO "projects_briefs_tenant_id_run_id_idx";
ALTER INDEX "projects_implementation_decisions_tenant_run_idx" RENAME TO "projects_decisions_tenant_id_run_id_idx";
ALTER INDEX "projects_agent_execution_reports_execution_id_sequence_key" RENAME TO "projects_execution_reports_execution_id_sequence_key";
ALTER INDEX "projects_agent_execution_reports_execution_id_source_ref_key" RENAME TO "projects_execution_reports_execution_id_source_ref_key";
ALTER INDEX "projects_agent_execution_reports_tenant_id_execution_id_idx" RENAME TO "projects_execution_reports_tenant_id_execution_id_idx";
ALTER INDEX "projects_agent_execution_reports_tenant_id_submitted_at_idx" RENAME TO "projects_execution_reports_tenant_id_submitted_at_idx";
ALTER INDEX "projects_agent_execution_usage_execution_id_key" RENAME TO "projects_execution_usage_execution_id_key";
ALTER INDEX "projects_agent_executions_parent_execution_id_idx" RENAME TO "projects_executions_parent_execution_id_idx";
ALTER INDEX "projects_agent_executions_tenant_brief_idx" RENAME TO "projects_executions_tenant_id_brief_id_idx";
ALTER INDEX "projects_agent_executions_tenant_id_canonical_model_key_idx" RENAME TO "projects_executions_tenant_id_canonical_model_key_idx";
ALTER INDEX "projects_agent_executions_tenant_id_harness_session_id_idx" RENAME TO "projects_executions_tenant_id_harness_session_id_idx";
ALTER INDEX "projects_agent_executions_tenant_id_source_ref_key" RENAME TO "projects_executions_tenant_id_source_ref_key";
ALTER INDEX "projects_agent_executions_tenant_run_idx" RENAME TO "projects_executions_tenant_id_run_id_idx";
ALTER INDEX "projects_implementation_dependencies_run_edge_key" RENAME TO "projects_run_dependencies_run_id_from_type_from_id_to_type__key";
ALTER INDEX "projects_implementation_dependencies_tenant_run_idx" RENAME TO "projects_run_dependencies_tenant_id_run_id_idx";
ALTER INDEX "projects_implementation_steps_run_key_key" RENAME TO "projects_run_steps_run_id_key_key";
ALTER INDEX "projects_implementation_steps_tenant_id_source_ref_key" RENAME TO "projects_run_steps_tenant_id_source_ref_key";
ALTER INDEX "projects_implementation_steps_tenant_run_idx" RENAME TO "projects_run_steps_tenant_id_run_id_idx";
ALTER INDEX "projects_implementation_task_attempts_execution_idx" RENAME TO "projects_run_task_attempts_tenant_id_execution_id_idx";
ALTER INDEX "projects_implementation_task_attempts_run_status_idx" RENAME TO "projects_run_task_attempts_tenant_id_run_id_status_idx";
ALTER INDEX "projects_implementation_task_attempts_task_created_idx" RENAME TO "projects_run_task_attempts_tenant_id_task_id_created_at_idx";
ALTER INDEX "projects_implementation_task_attempts_tenant_source_ref_key" RENAME TO "projects_run_task_attempts_tenant_id_source_ref_key";
ALTER INDEX "projects_implementation_task_sync_links_session_revision_idx" RENAME TO "projects_run_task_sync_links_tenant_id_harness_session_id_e_idx";
ALTER INDEX "projects_implementation_task_sync_links_task_idx" RENAME TO "projects_run_task_sync_links_tenant_id_task_id_idx";
ALTER INDEX "projects_implementation_task_sync_states_run_activity_idx" RENAME TO "projects_run_task_sync_states_tenant_id_run_id_last_synced__idx";
ALTER INDEX "projects_implementation_tasks_assigned_execution_idx" RENAME TO "projects_run_tasks_tenant_id_assigned_execution_id_idx";
ALTER INDEX "projects_implementation_tasks_issue_status_position_idx" RENAME TO "projects_run_tasks_tenant_id_project_id_issue_id_status_pos_idx";
ALTER INDEX "projects_implementation_tasks_tenant_issue_key_key" RENAME TO "projects_run_tasks_tenant_id_issue_id_key_key";
ALTER INDEX "projects_implementation_tasks_tenant_source_ref_key" RENAME TO "projects_run_tasks_tenant_id_source_ref_key";
ALTER INDEX "projects_implementation_runs_issue_number_key" RENAME TO "projects_runs_issue_id_number_key";
ALTER INDEX "projects_implementation_runs_plan_revision_idx" RENAME TO "projects_runs_tenant_id_plan_page_id_plan_revision_id_idx";
ALTER INDEX "projects_implementation_runs_tenant_harness_session_idx" RENAME TO "projects_runs_tenant_id_harness_session_id_idx";
ALTER INDEX "projects_implementation_runs_tenant_id_updated_at_idx" RENAME TO "projects_runs_tenant_id_updated_at_idx";
ALTER INDEX "projects_implementation_runs_tenant_id_wait_expected_until_idx" RENAME TO "projects_runs_tenant_id_wait_expected_until_idx";
ALTER INDEX "projects_implementation_runs_tenant_issue_idx" RENAME TO "projects_runs_tenant_id_issue_id_idx";
ALTER INDEX "projects_implementation_runs_tenant_project_idx" RENAME TO "projects_runs_tenant_id_project_id_idx";
ALTER INDEX "projects_implementation_runs_tenant_source_ref_key" RENAME TO "projects_runs_tenant_id_source_ref_key";
ALTER INDEX "projects_verification_checks_tenant_run_idx" RENAME TO "projects_verifications_tenant_id_run_id_idx";

COMMIT;
