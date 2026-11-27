-- Phase 4 item 2 corrections from full DB suite verification:
-- 1. Issue.status and ProjectBaselineItem.status mirror tenant/team-defined
--    WorkflowState.key (open kebab-case keys, backed by workflow_state_id FK),
--    so drop the overly narrow 6-value CHECKs.
-- 2. Align five CHECK constraints with the full owning enums used in code:
--    - ExecutionRuntimeBinding.runtimeStatus: managed daemon + external harness terminal statuses
--    - Plan.kind: PLAN_PAGE_KINDS + planKindSchema
--    - RunTaskAttempt.status: runTaskAttemptStatusSchema (includes 'failed')
--    - TeamAuditEvent.type: add team.member_added, team.member_role_changed, project.team_added
--    - WorkItemDevelopmentLink.kind: add internal 'adoption' link kind
-- Generated from STATE_CHECKS via `pnpm --filter @876/projects-api db:state-checks`.

ALTER TABLE "projects_issues" DROP CONSTRAINT IF EXISTS "projects_issues_status_check";
ALTER TABLE "projects_project_baseline_items" DROP CONSTRAINT IF EXISTS "projects_project_baseline_items_status_check";

ALTER TABLE "projects_execution_runtime_bindings" DROP CONSTRAINT IF EXISTS "projects_execution_runtime_bindings_runtime_status_check";
ALTER TABLE "projects_execution_runtime_bindings" ADD CONSTRAINT "projects_execution_runtime_bindings_runtime_status_check"
  CHECK ("runtime_status" IN ('pending', 'starting', 'connected', 'running', 'exited', 'lost', 'startup_failed', 'cancelled', 'completed', 'failed', 'canceled')) NOT VALID;
ALTER TABLE "projects_execution_runtime_bindings" VALIDATE CONSTRAINT "projects_execution_runtime_bindings_runtime_status_check";

ALTER TABLE "projects_plans" DROP CONSTRAINT IF EXISTS "projects_plans_kind_check";
ALTER TABLE "projects_plans" ADD CONSTRAINT "projects_plans_kind_check"
  CHECK ("kind" IN ('plan', 'issue-plan', 'exploration', 'project', 'goal-plan', 'implementation')) NOT VALID;
ALTER TABLE "projects_plans" VALIDATE CONSTRAINT "projects_plans_kind_check";

ALTER TABLE "projects_run_task_attempts" DROP CONSTRAINT IF EXISTS "projects_run_task_attempts_status_check";
ALTER TABLE "projects_run_task_attempts" ADD CONSTRAINT "projects_run_task_attempts_status_check"
  CHECK ("status" IN ('pending', 'in-progress', 'blocked', 'completed', 'canceled', 'skipped', 'failed')) NOT VALID;
ALTER TABLE "projects_run_task_attempts" VALIDATE CONSTRAINT "projects_run_task_attempts_status_check";

ALTER TABLE "projects_team_audit_events" DROP CONSTRAINT IF EXISTS "projects_team_audit_events_type_check";
ALTER TABLE "projects_team_audit_events" ADD CONSTRAINT "projects_team_audit_events_type_check"
  CHECK ("type" IN ('team.created', 'team.updated', 'team.parent_changed', 'team.retired', 'team.restored', 'team.member_added', 'team.member_role_changed', 'team.member_removed', 'team.owner_claimed', 'project.lead_team_changed', 'project.team_added', 'project.team_removed', 'team.group_sync_completed', 'team.group_binding_created', 'team.group_sync_failed', 'team.group_binding_removed')) NOT VALID;
ALTER TABLE "projects_team_audit_events" VALIDATE CONSTRAINT "projects_team_audit_events_type_check";

ALTER TABLE "work_item_development_links" DROP CONSTRAINT IF EXISTS "work_item_development_links_kind_check";
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_kind_check"
  CHECK ("kind" IN ('branch', 'pull-request', 'commit', 'deploy', 'deployment', 'adoption')) NOT VALID;
ALTER TABLE "work_item_development_links" VALIDATE CONSTRAINT "work_item_development_links_kind_check";
