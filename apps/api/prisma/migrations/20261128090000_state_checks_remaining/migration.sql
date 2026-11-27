-- Phase 4 item 2 (part 2): remaining closed state columns get a CHECK generated
-- from the Zod enum that owns them (src/db/state-checks.ts; regenerate with
-- `pnpm --filter @876/projects-api db:state-checks`).

ALTER TABLE "projects_ai_catalog_external_refs" DROP CONSTRAINT IF EXISTS "projects_ai_catalog_external_refs_entity_type_check";
ALTER TABLE "projects_ai_catalog_external_refs" ADD CONSTRAINT "projects_ai_catalog_external_refs_entity_type_check"
  CHECK ("entity_type" IN ('model', 'harness', 'provider', 'route')) NOT VALID;
ALTER TABLE "projects_ai_catalog_external_refs" VALIDATE CONSTRAINT "projects_ai_catalog_external_refs_entity_type_check";

ALTER TABLE "projects_ai_catalog_sources" DROP CONSTRAINT IF EXISTS "projects_ai_catalog_sources_type_check";
ALTER TABLE "projects_ai_catalog_sources" ADD CONSTRAINT "projects_ai_catalog_sources_type_check"
  CHECK ("type" IN ('manual', 'provider-api', 'harness', 'aggregator', 'seed', 'runtime')) NOT VALID;
ALTER TABLE "projects_ai_catalog_sources" VALIDATE CONSTRAINT "projects_ai_catalog_sources_type_check";

ALTER TABLE "projects_ai_catalog_sync_runs" DROP CONSTRAINT IF EXISTS "projects_ai_catalog_sync_runs_status_check";
ALTER TABLE "projects_ai_catalog_sync_runs" ADD CONSTRAINT "projects_ai_catalog_sync_runs_status_check"
  CHECK ("status" IN ('running', 'completed', 'failed')) NOT VALID;
ALTER TABLE "projects_ai_catalog_sync_runs" VALIDATE CONSTRAINT "projects_ai_catalog_sync_runs_status_check";

ALTER TABLE "projects_ai_harness_models" DROP CONSTRAINT IF EXISTS "projects_ai_harness_models_status_check";
ALTER TABLE "projects_ai_harness_models" ADD CONSTRAINT "projects_ai_harness_models_status_check"
  CHECK ("status" IN ('active', 'deprecated', 'retired', 'observed', 'unknown')) NOT VALID;
ALTER TABLE "projects_ai_harness_models" VALIDATE CONSTRAINT "projects_ai_harness_models_status_check";

ALTER TABLE "projects_ai_provider_models" DROP CONSTRAINT IF EXISTS "projects_ai_provider_models_status_check";
ALTER TABLE "projects_ai_provider_models" ADD CONSTRAINT "projects_ai_provider_models_status_check"
  CHECK ("status" IN ('active', 'deprecated', 'retired', 'observed', 'unknown')) NOT VALID;
ALTER TABLE "projects_ai_provider_models" VALIDATE CONSTRAINT "projects_ai_provider_models_status_check";

ALTER TABLE "projects_ai_routes" DROP CONSTRAINT IF EXISTS "projects_ai_routes_kind_check";
ALTER TABLE "projects_ai_routes" ADD CONSTRAINT "projects_ai_routes_kind_check"
  CHECK ("kind" IS NULL OR "kind" IN ('native', 'gateway', 'subscription', 'local')) NOT VALID;
ALTER TABLE "projects_ai_routes" VALIDATE CONSTRAINT "projects_ai_routes_kind_check";

ALTER TABLE "projects_ai_routes" DROP CONSTRAINT IF EXISTS "projects_ai_routes_status_check";
ALTER TABLE "projects_ai_routes" ADD CONSTRAINT "projects_ai_routes_status_check"
  CHECK ("status" IN ('active', 'deprecated', 'retired', 'observed', 'unknown')) NOT VALID;
ALTER TABLE "projects_ai_routes" VALIDATE CONSTRAINT "projects_ai_routes_status_check";

ALTER TABLE "projects_automation_events" DROP CONSTRAINT IF EXISTS "projects_automation_events_type_check";
ALTER TABLE "projects_automation_events" ADD CONSTRAINT "projects_automation_events_type_check"
  CHECK ("type" IN ('work-item.created', 'work-item.updated', 'work-item.state-changed', 'development.branch.created', 'development.branch.copied', 'development.pull-request.drafted', 'development.pull-request.opened', 'development.pull-request.ready', 'development.pull-request.review-requested', 'development.pull-request.approved', 'development.pull-request.changes-requested', 'development.pull-request.ready-for-merge', 'development.pull-request.checks-passed', 'development.pull-request.checks-failed', 'development.pull-request.merged', 'development.pull-request.closed', 'development.commit.default-branch', 'delivery.finalized', 'run.completed', 'execution.completed', 'execution.started', 'execution.failed', 'execution.canceled', 'execution.interrupted', 'execution.quota-exhausted', 'execution.killed', 'goal.completed', 'due-date.approaching', 'time-entry.submitted', 'budget.threshold-reached', 'custom-record.created', 'custom-record.updated', 'custom-record.status-changed')) NOT VALID;
ALTER TABLE "projects_automation_events" VALIDATE CONSTRAINT "projects_automation_events_type_check";

ALTER TABLE "projects_change_entries" DROP CONSTRAINT IF EXISTS "projects_change_entries_category_check";
ALTER TABLE "projects_change_entries" ADD CONSTRAINT "projects_change_entries_category_check"
  CHECK ("category" IN ('added', 'changed', 'deprecated', 'removed', 'fixed', 'security')) NOT VALID;
ALTER TABLE "projects_change_entries" VALIDATE CONSTRAINT "projects_change_entries_category_check";

ALTER TABLE "code_pull_requests" DROP CONSTRAINT IF EXISTS "code_pull_requests_checks_state_check";
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_checks_state_check"
  CHECK ("checks_state" IN ('UNKNOWN', 'PENDING', 'PASSING', 'FAILING', 'CANCELLED')) NOT VALID;
ALTER TABLE "code_pull_requests" VALIDATE CONSTRAINT "code_pull_requests_checks_state_check";

ALTER TABLE "code_pull_requests" DROP CONSTRAINT IF EXISTS "code_pull_requests_mergeable_state_check";
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_mergeable_state_check"
  CHECK ("mergeable_state" IS NULL OR "mergeable_state" IN ('clean', 'blocked', 'unstable', 'dirty', 'behind', 'draft', 'unknown', 'has_hooks')) NOT VALID;
ALTER TABLE "code_pull_requests" VALIDATE CONSTRAINT "code_pull_requests_mergeable_state_check";

ALTER TABLE "code_pull_requests" DROP CONSTRAINT IF EXISTS "code_pull_requests_review_state_check";
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_review_state_check"
  CHECK ("review_state" IN ('NONE', 'PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'MIXED')) NOT VALID;
ALTER TABLE "code_pull_requests" VALIDATE CONSTRAINT "code_pull_requests_review_state_check";

ALTER TABLE "code_pull_requests" DROP CONSTRAINT IF EXISTS "code_pull_requests_state_check";
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_state_check"
  CHECK ("state" IN ('open', 'closed', 'merged')) NOT VALID;
ALTER TABLE "code_pull_requests" VALIDATE CONSTRAINT "code_pull_requests_state_check";

ALTER TABLE "code_pull_request_checks" DROP CONSTRAINT IF EXISTS "code_pull_request_checks_kind_check";
ALTER TABLE "code_pull_request_checks" ADD CONSTRAINT "code_pull_request_checks_kind_check"
  CHECK ("kind" IN ('check-run', 'check-suite', 'status')) NOT VALID;
ALTER TABLE "code_pull_request_checks" VALIDATE CONSTRAINT "code_pull_request_checks_kind_check";

ALTER TABLE "code_pull_request_checks" DROP CONSTRAINT IF EXISTS "code_pull_request_checks_state_check";
ALTER TABLE "code_pull_request_checks" ADD CONSTRAINT "code_pull_request_checks_state_check"
  CHECK ("state" IN ('PENDING', 'PASSING', 'FAILING', 'CANCELLED')) NOT VALID;
ALTER TABLE "code_pull_request_checks" VALIDATE CONSTRAINT "code_pull_request_checks_state_check";

ALTER TABLE "code_pull_request_previews" DROP CONSTRAINT IF EXISTS "code_pull_request_previews_state_check";
ALTER TABLE "code_pull_request_previews" ADD CONSTRAINT "code_pull_request_previews_state_check"
  CHECK ("state" IN ('pending', 'queued', 'in_progress', 'success', 'failure', 'error', 'inactive')) NOT VALID;
ALTER TABLE "code_pull_request_previews" VALIDATE CONSTRAINT "code_pull_request_previews_state_check";

ALTER TABLE "code_pull_request_reviewers" DROP CONSTRAINT IF EXISTS "code_pull_request_reviewers_kind_check";
ALTER TABLE "code_pull_request_reviewers" ADD CONSTRAINT "code_pull_request_reviewers_kind_check"
  CHECK ("kind" IN ('user', 'team')) NOT VALID;
ALTER TABLE "code_pull_request_reviewers" VALIDATE CONSTRAINT "code_pull_request_reviewers_kind_check";

ALTER TABLE "code_pull_request_reviewers" DROP CONSTRAINT IF EXISTS "code_pull_request_reviewers_state_check";
ALTER TABLE "code_pull_request_reviewers" ADD CONSTRAINT "code_pull_request_reviewers_state_check"
  CHECK ("state" IN ('PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'DISMISSED')) NOT VALID;
ALTER TABLE "code_pull_request_reviewers" VALIDATE CONSTRAINT "code_pull_request_reviewers_state_check";

ALTER TABLE "projects_comments" DROP CONSTRAINT IF EXISTS "projects_comments_actor_type_check";
ALTER TABLE "projects_comments" ADD CONSTRAINT "projects_comments_actor_type_check"
  CHECK ("actor_type" IS NULL OR "actor_type" IN ('user', 'agent', 'system', 'integration', 'untrusted-external')) NOT VALID;
ALTER TABLE "projects_comments" VALIDATE CONSTRAINT "projects_comments_actor_type_check";

ALTER TABLE "projects_daemon_commands" DROP CONSTRAINT IF EXISTS "projects_daemon_commands_kind_check";
ALTER TABLE "projects_daemon_commands" ADD CONSTRAINT "projects_daemon_commands_kind_check"
  CHECK ("kind" IN ('resume', 'heavy_job')) NOT VALID;
ALTER TABLE "projects_daemon_commands" VALIDATE CONSTRAINT "projects_daemon_commands_kind_check";

ALTER TABLE "projects_decisions" DROP CONSTRAINT IF EXISTS "projects_decisions_kind_check";
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_kind_check"
  CHECK ("kind" IN ('decision', 'deviation', 'constraint', 'assumption', 'open-question')) NOT VALID;
ALTER TABLE "projects_decisions" VALIDATE CONSTRAINT "projects_decisions_kind_check";

ALTER TABLE "projects_delegation_access_requests" DROP CONSTRAINT IF EXISTS "projects_delegation_access_requests_status_check";
ALTER TABLE "projects_delegation_access_requests" ADD CONSTRAINT "projects_delegation_access_requests_status_check"
  CHECK ("status" IN ('pending', 'approved', 'denied')) NOT VALID;
ALTER TABLE "projects_delegation_access_requests" VALIDATE CONSTRAINT "projects_delegation_access_requests_status_check";

ALTER TABLE "projects_delegation_tokens" DROP CONSTRAINT IF EXISTS "projects_delegation_tokens_scope_role_check";
ALTER TABLE "projects_delegation_tokens" ADD CONSTRAINT "projects_delegation_tokens_scope_role_check"
  CHECK ("scope_role" IN ('worker', 'orchestrator')) NOT VALID;
ALTER TABLE "projects_delegation_tokens" VALIDATE CONSTRAINT "projects_delegation_tokens_scope_role_check";

ALTER TABLE "projects_docs_page_links" DROP CONSTRAINT IF EXISTS "projects_docs_page_links_target_type_check";
ALTER TABLE "projects_docs_page_links" ADD CONSTRAINT "projects_docs_page_links_target_type_check"
  CHECK ("target_type" IN ('software-entity', 'issue', 'goal', 'run', 'plan', 'decision', 'doc')) NOT VALID;
ALTER TABLE "projects_docs_page_links" VALIDATE CONSTRAINT "projects_docs_page_links_target_type_check";

ALTER TABLE "projects_docs_publications" DROP CONSTRAINT IF EXISTS "projects_docs_publications_published_by_kind_check";
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_published_by_kind_check"
  CHECK ("published_by_kind" IS NULL OR "published_by_kind" IN ('user', 'execution', 'generator')) NOT VALID;
ALTER TABLE "projects_docs_publications" VALIDATE CONSTRAINT "projects_docs_publications_published_by_kind_check";

ALTER TABLE "projects_docs_revisions" DROP CONSTRAINT IF EXISTS "projects_docs_revisions_drafted_by_kind_check";
ALTER TABLE "projects_docs_revisions" ADD CONSTRAINT "projects_docs_revisions_drafted_by_kind_check"
  CHECK ("drafted_by_kind" IN ('user', 'execution', 'generator')) NOT VALID;
ALTER TABLE "projects_docs_revisions" VALIDATE CONSTRAINT "projects_docs_revisions_drafted_by_kind_check";

ALTER TABLE "projects_docs_teamspace_group_bindings" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_group_bindings_last_sync_status_check";
ALTER TABLE "projects_docs_teamspace_group_bindings" ADD CONSTRAINT "projects_docs_teamspace_group_bindings_last_sync_status_check"
  CHECK ("last_sync_status" IS NULL OR "last_sync_status" IN ('success', 'failed')) NOT VALID;
ALTER TABLE "projects_docs_teamspace_group_bindings" VALIDATE CONSTRAINT "projects_docs_teamspace_group_bindings_last_sync_status_check";

ALTER TABLE "projects_docs_teamspace_team_bindings" DROP CONSTRAINT IF EXISTS "projects_docs_teamspace_team_bindings_last_sync_status_check";
ALTER TABLE "projects_docs_teamspace_team_bindings" ADD CONSTRAINT "projects_docs_teamspace_team_bindings_last_sync_status_check"
  CHECK ("last_sync_status" IS NULL OR "last_sync_status" IN ('success', 'failed')) NOT VALID;
ALTER TABLE "projects_docs_teamspace_team_bindings" VALIDATE CONSTRAINT "projects_docs_teamspace_team_bindings_last_sync_status_check";

ALTER TABLE "projects_executions" DROP CONSTRAINT IF EXISTS "projects_executions_session_activity_kind_check";
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_session_activity_kind_check"
  CHECK ("session_activity_kind" IS NULL OR "session_activity_kind" IN ('reading', 'editing', 'running', 'searching', 'delegating', 'waiting', 'thinking')) NOT VALID;
ALTER TABLE "projects_executions" VALIDATE CONSTRAINT "projects_executions_session_activity_kind_check";

ALTER TABLE "projects_execution_items" DROP CONSTRAINT IF EXISTS "projects_execution_items_kind_check";
ALTER TABLE "projects_execution_items" ADD CONSTRAINT "projects_execution_items_kind_check"
  CHECK ("kind" IN ('tool_call', 'command', 'edit', 'mcp_call', 'model_call', 'approval', 'subagent', 'compaction', 'error')) NOT VALID;
ALTER TABLE "projects_execution_items" VALIDATE CONSTRAINT "projects_execution_items_kind_check";

ALTER TABLE "projects_execution_items" DROP CONSTRAINT IF EXISTS "projects_execution_items_status_check";
ALTER TABLE "projects_execution_items" ADD CONSTRAINT "projects_execution_items_status_check"
  CHECK ("status" IN ('in_progress', 'completed', 'failed')) NOT VALID;
ALTER TABLE "projects_execution_items" VALIDATE CONSTRAINT "projects_execution_items_status_check";

ALTER TABLE "projects_external_import_links" DROP CONSTRAINT IF EXISTS "projects_external_import_links_kind_check";
ALTER TABLE "projects_external_import_links" ADD CONSTRAINT "projects_external_import_links_kind_check"
  CHECK ("kind" IN ('initiative', 'initiative-project', 'milestone', 'comment', 'attachment', 'project-team')) NOT VALID;
ALTER TABLE "projects_external_import_links" VALIDATE CONSTRAINT "projects_external_import_links_kind_check";

ALTER TABLE "projects_external_publications" DROP CONSTRAINT IF EXISTS "projects_external_publications_status_check";
ALTER TABLE "projects_external_publications" ADD CONSTRAINT "projects_external_publications_status_check"
  CHECK ("status" IN ('reserved', 'attempting', 'remote-created', 'linked')) NOT VALID;
ALTER TABLE "projects_external_publications" VALIDATE CONSTRAINT "projects_external_publications_status_check";

ALTER TABLE "projects_external_work_item_links" DROP CONSTRAINT IF EXISTS "projects_external_work_item_links_kind_check";
ALTER TABLE "projects_external_work_item_links" ADD CONSTRAINT "projects_external_work_item_links_kind_check"
  CHECK ("kind" IN ('issue', 'work-item')) NOT VALID;
ALTER TABLE "projects_external_work_item_links" VALIDATE CONSTRAINT "projects_external_work_item_links_kind_check";

ALTER TABLE "projects_github_webhook_receipts" DROP CONSTRAINT IF EXISTS "projects_github_webhook_receipts_event_kind_check";
ALTER TABLE "projects_github_webhook_receipts" ADD CONSTRAINT "projects_github_webhook_receipts_event_kind_check"
  CHECK ("event_kind" IN ('issues', 'pull-request-merged', 'pull-request-updated', 'push-updated', 'pull-request-review', 'check', 'deployment-status', 'installation', 'installation-repositories', 'repository', 'issue-comment', 'pull-request-comment')) NOT VALID;
ALTER TABLE "projects_github_webhook_receipts" VALIDATE CONSTRAINT "projects_github_webhook_receipts_event_kind_check";

ALTER TABLE "projects_github_webhook_receipts" DROP CONSTRAINT IF EXISTS "projects_github_webhook_receipts_status_check";
ALTER TABLE "projects_github_webhook_receipts" ADD CONSTRAINT "projects_github_webhook_receipts_status_check"
  CHECK ("status" IN ('pending', 'processed')) NOT VALID;
ALTER TABLE "projects_github_webhook_receipts" VALIDATE CONSTRAINT "projects_github_webhook_receipts_status_check";

ALTER TABLE "projects_github_workspace_installations" DROP CONSTRAINT IF EXISTS "projects_github_workspace_installations_state_check";
ALTER TABLE "projects_github_workspace_installations" ADD CONSTRAINT "projects_github_workspace_installations_state_check"
  CHECK ("state" IN ('active', 'suspended', 'removed')) NOT VALID;
ALTER TABLE "projects_github_workspace_installations" VALIDATE CONSTRAINT "projects_github_workspace_installations_state_check";

ALTER TABLE "projects_goal_events" DROP CONSTRAINT IF EXISTS "projects_goal_events_type_check";
ALTER TABLE "projects_goal_events" ADD CONSTRAINT "projects_goal_events_type_check"
  CHECK ("type" IN ('created', 'updated', 'status-changed', 'comment-added', 'comment-updated', 'comment-deleted', 'custom-fields-updated')) NOT VALID;
ALTER TABLE "projects_goal_events" VALIDATE CONSTRAINT "projects_goal_events_type_check";

ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_status_check";
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_status_check"
  CHECK ("status" IN ('draft', 'published', 'retired')) NOT VALID;
ALTER TABLE "guidance_artifacts" VALIDATE CONSTRAINT "guidance_artifacts_status_check";

ALTER TABLE "historical_run_reconciliations" DROP CONSTRAINT IF EXISTS "historical_run_reconciliations_original_status_check";
ALTER TABLE "historical_run_reconciliations" ADD CONSTRAINT "historical_run_reconciliations_original_status_check"
  CHECK ("original_status" IN ('proposed', 'planning', 'ready', 'implementing', 'verifying', 'blocked', 'completed', 'canceled', 'failed')) NOT VALID;
ALTER TABLE "historical_run_reconciliations" VALIDATE CONSTRAINT "historical_run_reconciliations_original_status_check";

ALTER TABLE "projects_import_jobs" DROP CONSTRAINT IF EXISTS "projects_import_jobs_fetch_status_check";
ALTER TABLE "projects_import_jobs" ADD CONSTRAINT "projects_import_jobs_fetch_status_check"
  CHECK ("fetch_status" IS NULL OR "fetch_status" IN ('fetching', 'paused', 'complete', 'failed')) NOT VALID;
ALTER TABLE "projects_import_jobs" VALIDATE CONSTRAINT "projects_import_jobs_fetch_status_check";

ALTER TABLE "projects_import_jobs" DROP CONSTRAINT IF EXISTS "projects_import_jobs_status_check";
ALTER TABLE "projects_import_jobs" ADD CONSTRAINT "projects_import_jobs_status_check"
  CHECK ("status" IN ('preview', 'committing', 'committed', 'partial')) NOT VALID;
ALTER TABLE "projects_import_jobs" VALIDATE CONSTRAINT "projects_import_jobs_status_check";

ALTER TABLE "projects_import_job_rows" DROP CONSTRAINT IF EXISTS "projects_import_job_rows_kind_check";
ALTER TABLE "projects_import_job_rows" ADD CONSTRAINT "projects_import_job_rows_kind_check"
  CHECK ("kind" IN ('work-item', 'time-entry')) NOT VALID;
ALTER TABLE "projects_import_job_rows" VALIDATE CONSTRAINT "projects_import_job_rows_kind_check";

ALTER TABLE "projects_import_job_rows" DROP CONSTRAINT IF EXISTS "projects_import_job_rows_status_check";
ALTER TABLE "projects_import_job_rows" ADD CONSTRAINT "projects_import_job_rows_status_check"
  CHECK ("status" IN ('pending', 'invalid', 'succeeded', 'failed')) NOT VALID;
ALTER TABLE "projects_import_job_rows" VALIDATE CONSTRAINT "projects_import_job_rows_status_check";

ALTER TABLE "projects_issue_events" DROP CONSTRAINT IF EXISTS "projects_issue_events_actor_type_check";
ALTER TABLE "projects_issue_events" ADD CONSTRAINT "projects_issue_events_actor_type_check"
  CHECK ("actor_type" IN ('user', 'agent', 'system')) NOT VALID;
ALTER TABLE "projects_issue_events" VALIDATE CONSTRAINT "projects_issue_events_actor_type_check";

ALTER TABLE "projects_issue_events" DROP CONSTRAINT IF EXISTS "projects_issue_events_type_check";
ALTER TABLE "projects_issue_events" ADD CONSTRAINT "projects_issue_events_type_check"
  CHECK ("type" IN ('created', 'deleted', 'archived', 'restored', 'title-changed', 'description-changed', 'due-date-changed', 'status-changed', 'closed', 'reopened', 'priority-changed', 'work-kind-changed', 'assigned', 'unassigned', 'project-changed', 'issue.team_changed', 'goal-changed', 'task-list-changed', 'cycle-changed', 'release-changed', 'introduced-in-release-changed', 'labeled', 'unlabeled', 'properties-changed', 'identifier-changed', 'visibility-changed', 'parent-changed', 'relation-added', 'relation-removed', 'duplicate-marked', 'dependency-added', 'dependency-updated', 'dependency-removed')) NOT VALID;
ALTER TABLE "projects_issue_events" VALIDATE CONSTRAINT "projects_issue_events_type_check";

ALTER TABLE "projects_local_work_records" DROP CONSTRAINT IF EXISTS "projects_local_work_records_kind_check";
ALTER TABLE "projects_local_work_records" ADD CONSTRAINT "projects_local_work_records_kind_check"
  CHECK ("kind" IN ('calendar', 'event', 'reminder', 'event_participant', 'recurrence_rule')) NOT VALID;
ALTER TABLE "projects_local_work_records" VALIDATE CONSTRAINT "projects_local_work_records_kind_check";

ALTER TABLE "projects_machines" DROP CONSTRAINT IF EXISTS "projects_machines_role_check";
ALTER TABLE "projects_machines" ADD CONSTRAINT "projects_machines_role_check"
  CHECK ("role" IN ('interactive', 'agents')) NOT VALID;
ALTER TABLE "projects_machines" VALIDATE CONSTRAINT "projects_machines_role_check";

ALTER TABLE "projects_machine_commands" DROP CONSTRAINT IF EXISTS "projects_machine_commands_kind_check";
ALTER TABLE "projects_machine_commands" ADD CONSTRAINT "projects_machine_commands_kind_check"
  CHECK ("kind" IN ('cleanup', 'stop')) NOT VALID;
ALTER TABLE "projects_machine_commands" VALIDATE CONSTRAINT "projects_machine_commands_kind_check";

ALTER TABLE "projects_plan_associations" DROP CONSTRAINT IF EXISTS "projects_plan_associations_target_type_check";
ALTER TABLE "projects_plan_associations" ADD CONSTRAINT "projects_plan_associations_target_type_check"
  CHECK ("target_type" IN ('project', 'goal', 'issue', 'run', 'software-entity', 'capture', 'plan')) NOT VALID;
ALTER TABLE "projects_plan_associations" VALIDATE CONSTRAINT "projects_plan_associations_target_type_check";

ALTER TABLE "projects_plan_revisions" DROP CONSTRAINT IF EXISTS "projects_plan_revisions_drafted_by_kind_check";
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_drafted_by_kind_check"
  CHECK ("drafted_by_kind" IS NULL OR "drafted_by_kind" IN ('user', 'execution')) NOT VALID;
ALTER TABLE "projects_plan_revisions" VALIDATE CONSTRAINT "projects_plan_revisions_drafted_by_kind_check";

ALTER TABLE "projects_plan_revisions" DROP CONSTRAINT IF EXISTS "projects_plan_revisions_status_check";
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_status_check"
  CHECK ("status" IS NULL OR "status" IN ('draft', 'active', 'superseded', 'completed')) NOT VALID;
ALTER TABLE "projects_plan_revisions" VALIDATE CONSTRAINT "projects_plan_revisions_status_check";

ALTER TABLE "projects_project_development_policies" DROP CONSTRAINT IF EXISTS "projects_project_development_policies_child_result_visibility_check";
ALTER TABLE "projects_project_development_policies" ADD CONSTRAINT "projects_project_development_policies_child_result_visibility_check"
  CHECK ("child_result_visibility" IN ('status-only', 'summary', 'full-report')) NOT VALID;
ALTER TABLE "projects_project_development_policies" VALIDATE CONSTRAINT "projects_project_development_policies_child_result_visibility_check";

ALTER TABLE "projects_event_links" DROP CONSTRAINT IF EXISTS "projects_event_links_kind_check";
ALTER TABLE "projects_event_links" ADD CONSTRAINT "projects_event_links_kind_check"
  CHECK ("kind" IN ('event', 'meeting')) NOT VALID;
ALTER TABLE "projects_event_links" VALIDATE CONSTRAINT "projects_event_links_kind_check";

ALTER TABLE "projects_project_sources" DROP CONSTRAINT IF EXISTS "projects_project_sources_kind_check";
ALTER TABLE "projects_project_sources" ADD CONSTRAINT "projects_project_sources_kind_check"
  CHECK ("kind" IN ('workspace', 'git', 'package', 'service', 'runtime', 'shared', 'other')) NOT VALID;
ALTER TABLE "projects_project_sources" VALIDATE CONSTRAINT "projects_project_sources_kind_check";

ALTER TABLE "projects_project_templates" DROP CONSTRAINT IF EXISTS "projects_project_templates_kind_check";
ALTER TABLE "projects_project_templates" ADD CONSTRAINT "projects_project_templates_kind_check"
  CHECK ("kind" IN ('project', 'issue')) NOT VALID;
ALTER TABLE "projects_project_templates" VALIDATE CONSTRAINT "projects_project_templates_kind_check";

ALTER TABLE "reconciliation_obligations" DROP CONSTRAINT IF EXISTS "reconciliation_obligations_status_check";
ALTER TABLE "reconciliation_obligations" ADD CONSTRAINT "reconciliation_obligations_status_check"
  CHECK ("status" IN ('pending', 'fulfilled', 'rejected')) NOT VALID;
ALTER TABLE "reconciliation_obligations" VALIDATE CONSTRAINT "reconciliation_obligations_status_check";

ALTER TABLE "projects_repository_changed_paths" DROP CONSTRAINT IF EXISTS "projects_repository_changed_paths_status_check";
ALTER TABLE "projects_repository_changed_paths" ADD CONSTRAINT "projects_repository_changed_paths_status_check"
  CHECK ("status" IN ('added', 'modified', 'deleted', 'removed', 'renamed', 'renamed-edited')) NOT VALID;
ALTER TABLE "projects_repository_changed_paths" VALIDATE CONSTRAINT "projects_repository_changed_paths_status_check";

ALTER TABLE "projects_resource_pins" DROP CONSTRAINT IF EXISTS "projects_resource_pins_subject_type_check";
ALTER TABLE "projects_resource_pins" ADD CONSTRAINT "projects_resource_pins_subject_type_check"
  CHECK ("subject_type" IN ('project', 'initiative')) NOT VALID;
ALTER TABLE "projects_resource_pins" VALIDATE CONSTRAINT "projects_resource_pins_subject_type_check";

ALTER TABLE "projects_runs" DROP CONSTRAINT IF EXISTS "projects_runs_docs_status_check";
ALTER TABLE "projects_runs" ADD CONSTRAINT "projects_runs_docs_status_check"
  CHECK ("docs_status" IS NULL OR "docs_status" IN ('pending', 'clean', 'needs-attention', 'failing')) NOT VALID;
ALTER TABLE "projects_runs" VALIDATE CONSTRAINT "projects_runs_docs_status_check";

ALTER TABLE "projects_software_entity_links" DROP CONSTRAINT IF EXISTS "projects_software_entity_links_docs_status_check";
ALTER TABLE "projects_software_entity_links" ADD CONSTRAINT "projects_software_entity_links_docs_status_check"
  CHECK ("docs_status" IS NULL OR "docs_status" IN ('open', 'resolved', 'no-impact')) NOT VALID;
ALTER TABLE "projects_software_entity_links" VALIDATE CONSTRAINT "projects_software_entity_links_docs_status_check";

ALTER TABLE "projects_software_entity_links" DROP CONSTRAINT IF EXISTS "projects_software_entity_links_subject_type_check";
ALTER TABLE "projects_software_entity_links" ADD CONSTRAINT "projects_software_entity_links_subject_type_check"
  CHECK ("subject_type" IN ('issue', 'run', 'goal', 'docs-page', 'decision', 'report')) NOT VALID;
ALTER TABLE "projects_software_entity_links" VALIDATE CONSTRAINT "projects_software_entity_links_subject_type_check";

ALTER TABLE "projects_status_updates" DROP CONSTRAINT IF EXISTS "projects_status_updates_subject_type_check";
ALTER TABLE "projects_status_updates" ADD CONSTRAINT "projects_status_updates_subject_type_check"
  CHECK ("subject_type" IN ('project', 'initiative')) NOT VALID;
ALTER TABLE "projects_status_updates" VALIDATE CONSTRAINT "projects_status_updates_subject_type_check";

ALTER TABLE "projects_team_audit_events" DROP CONSTRAINT IF EXISTS "projects_team_audit_events_type_check";
ALTER TABLE "projects_team_audit_events" ADD CONSTRAINT "projects_team_audit_events_type_check"
  CHECK ("type" IN ('team.created', 'team.updated', 'team.parent_changed', 'team.retired', 'team.restored', 'team.member_added', 'team.member_role_changed', 'team.member_removed', 'team.owner_claimed', 'project.lead_team_changed', 'project.team_added', 'project.team_removed', 'team.group_sync_completed', 'team.group_binding_created', 'team.group_sync_failed', 'team.group_binding_removed')) NOT VALID;
ALTER TABLE "projects_team_audit_events" VALIDATE CONSTRAINT "projects_team_audit_events_type_check";

ALTER TABLE "projects_webhook_deliveries" DROP CONSTRAINT IF EXISTS "projects_webhook_deliveries_status_check";
ALTER TABLE "projects_webhook_deliveries" ADD CONSTRAINT "projects_webhook_deliveries_status_check"
  CHECK ("status" IN ('pending', 'delivering', 'scheduled', 'delivered', 'failed')) NOT VALID;
ALTER TABLE "projects_webhook_deliveries" VALIDATE CONSTRAINT "projects_webhook_deliveries_status_check";
