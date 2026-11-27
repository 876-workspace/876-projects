-- Phase 4 item 2: state columns get a CHECK generated from the Zod enum that owns
-- them (src/db/state-checks.ts; regenerate with `pnpm db:state-checks`).
--
-- Rows fixed first (24 November dump): 22 executions had status 'cancelled', written
-- by the agent-session reconciler; the execution status enum spells it 'canceled'
-- and the reconciler now writes that.
UPDATE "projects_executions" SET "status" = 'canceled' WHERE "status" = 'cancelled';

ALTER TABLE "projects_agent_trace_artifacts" DROP CONSTRAINT IF EXISTS "projects_agent_trace_artifacts_capture_status_check";
ALTER TABLE "projects_agent_trace_artifacts" ADD CONSTRAINT "projects_agent_trace_artifacts_capture_status_check"
  CHECK ("capture_status" IN ('pending', 'uploading', 'captured', 'failed', 'incomplete', 'expired')) NOT VALID;
ALTER TABLE "projects_agent_trace_artifacts" VALIDATE CONSTRAINT "projects_agent_trace_artifacts_capture_status_check";

ALTER TABLE "projects_agent_trace_artifacts" DROP CONSTRAINT IF EXISTS "projects_agent_trace_artifacts_redaction_status_check";
ALTER TABLE "projects_agent_trace_artifacts" ADD CONSTRAINT "projects_agent_trace_artifacts_redaction_status_check"
  CHECK ("redaction_status" IN ('pending', 'redacted', 'skipped')) NOT VALID;
ALTER TABLE "projects_agent_trace_artifacts" VALIDATE CONSTRAINT "projects_agent_trace_artifacts_redaction_status_check";

ALTER TABLE "projects_agent_transcripts" DROP CONSTRAINT IF EXISTS "projects_agent_transcripts_capture_status_check";
ALTER TABLE "projects_agent_transcripts" ADD CONSTRAINT "projects_agent_transcripts_capture_status_check"
  CHECK ("capture_status" IN ('pending', 'uploading', 'captured', 'failed', 'incomplete', 'expired')) NOT VALID;
ALTER TABLE "projects_agent_transcripts" VALIDATE CONSTRAINT "projects_agent_transcripts_capture_status_check";

ALTER TABLE "projects_agent_transcripts" DROP CONSTRAINT IF EXISTS "projects_agent_transcripts_redaction_status_check";
ALTER TABLE "projects_agent_transcripts" ADD CONSTRAINT "projects_agent_transcripts_redaction_status_check"
  CHECK ("redaction_status" IN ('pending', 'redacted', 'skipped')) NOT VALID;
ALTER TABLE "projects_agent_transcripts" VALIDATE CONSTRAINT "projects_agent_transcripts_redaction_status_check";

ALTER TABLE "projects_agent_transcripts" DROP CONSTRAINT IF EXISTS "projects_agent_transcripts_scope_check";
ALTER TABLE "projects_agent_transcripts" ADD CONSTRAINT "projects_agent_transcripts_scope_check"
  CHECK ("scope" IN ('session', 'execution', 'subagent')) NOT VALID;
ALTER TABLE "projects_agent_transcripts" VALIDATE CONSTRAINT "projects_agent_transcripts_scope_check";

ALTER TABLE "projects_ai_harnesses" DROP CONSTRAINT IF EXISTS "projects_ai_harnesses_kind_check";
ALTER TABLE "projects_ai_harnesses" ADD CONSTRAINT "projects_ai_harnesses_kind_check"
  CHECK ("kind" IS NULL OR "kind" IN ('coding-agent', 'ide-agent', 'terminal-agent', 'cloud-agent', 'controller', 'host', 'general-ai-surface')) NOT VALID;
ALTER TABLE "projects_ai_harnesses" VALIDATE CONSTRAINT "projects_ai_harnesses_kind_check";

ALTER TABLE "projects_ai_harnesses" DROP CONSTRAINT IF EXISTS "projects_ai_harnesses_status_check";
ALTER TABLE "projects_ai_harnesses" ADD CONSTRAINT "projects_ai_harnesses_status_check"
  CHECK ("status" IN ('active', 'deprecated', 'retired', 'observed', 'unknown')) NOT VALID;
ALTER TABLE "projects_ai_harnesses" VALIDATE CONSTRAINT "projects_ai_harnesses_status_check";

ALTER TABLE "projects_ai_harnesses" DROP CONSTRAINT IF EXISTS "projects_ai_harnesses_verification_status_check";
ALTER TABLE "projects_ai_harnesses" ADD CONSTRAINT "projects_ai_harnesses_verification_status_check"
  CHECK ("verification_status" IN ('authoritative', 'verified', 'ecosystem-observed', 'unverified')) NOT VALID;
ALTER TABLE "projects_ai_harnesses" VALIDATE CONSTRAINT "projects_ai_harnesses_verification_status_check";

ALTER TABLE "projects_ai_models" DROP CONSTRAINT IF EXISTS "projects_ai_models_verification_status_check";
ALTER TABLE "projects_ai_models" ADD CONSTRAINT "projects_ai_models_verification_status_check"
  CHECK ("verification_status" IN ('authoritative', 'verified', 'ecosystem-observed', 'unverified')) NOT VALID;
ALTER TABLE "projects_ai_models" VALIDATE CONSTRAINT "projects_ai_models_verification_status_check";

ALTER TABLE "projects_ai_model_organizations" DROP CONSTRAINT IF EXISTS "projects_ai_model_organizations_role_check";
ALTER TABLE "projects_ai_model_organizations" ADD CONSTRAINT "projects_ai_model_organizations_role_check"
  CHECK ("role" IN ('developer', 'owner', 'publisher', 'collaborator')) NOT VALID;
ALTER TABLE "projects_ai_model_organizations" VALIDATE CONSTRAINT "projects_ai_model_organizations_role_check";

ALTER TABLE "projects_ai_organizations" DROP CONSTRAINT IF EXISTS "projects_ai_organizations_status_check";
ALTER TABLE "projects_ai_organizations" ADD CONSTRAINT "projects_ai_organizations_status_check"
  CHECK ("status" IN ('active', 'inactive', 'acquired', 'unknown')) NOT VALID;
ALTER TABLE "projects_ai_organizations" VALIDATE CONSTRAINT "projects_ai_organizations_status_check";

ALTER TABLE "projects_ai_organizations" DROP CONSTRAINT IF EXISTS "projects_ai_organizations_type_check";
ALTER TABLE "projects_ai_organizations" ADD CONSTRAINT "projects_ai_organizations_type_check"
  CHECK ("type" IN ('company', 'research-lab', 'foundation', 'community', 'academic', 'other')) NOT VALID;
ALTER TABLE "projects_ai_organizations" VALIDATE CONSTRAINT "projects_ai_organizations_type_check";

ALTER TABLE "projects_ai_organizations" DROP CONSTRAINT IF EXISTS "projects_ai_organizations_verification_status_check";
ALTER TABLE "projects_ai_organizations" ADD CONSTRAINT "projects_ai_organizations_verification_status_check"
  CHECK ("verification_status" IN ('authoritative', 'verified', 'ecosystem-observed', 'unverified')) NOT VALID;
ALTER TABLE "projects_ai_organizations" VALIDATE CONSTRAINT "projects_ai_organizations_verification_status_check";

ALTER TABLE "projects_automation_events" DROP CONSTRAINT IF EXISTS "projects_automation_events_subject_type_check";
ALTER TABLE "projects_automation_events" ADD CONSTRAINT "projects_automation_events_subject_type_check"
  CHECK ("subject_type" IN ('work-item', 'goal', 'time-entry', 'budget', 'custom-record')) NOT VALID;
ALTER TABLE "projects_automation_events" VALIDATE CONSTRAINT "projects_automation_events_subject_type_check";

ALTER TABLE "projects_captures" DROP CONSTRAINT IF EXISTS "projects_captures_status_check";
ALTER TABLE "projects_captures" ADD CONSTRAINT "projects_captures_status_check"
  CHECK ("status" IN ('inbox', 'promoted', 'discarded')) NOT VALID;
ALTER TABLE "projects_captures" VALIDATE CONSTRAINT "projects_captures_status_check";

ALTER TABLE "projects_custom_fields" DROP CONSTRAINT IF EXISTS "projects_custom_fields_field_type_check";
ALTER TABLE "projects_custom_fields" ADD CONSTRAINT "projects_custom_fields_field_type_check"
  CHECK ("field_type" IN ('text', 'textarea', 'number', 'decimal', 'boolean', 'date', 'select', 'multi-select', 'user', 'url')) NOT VALID;
ALTER TABLE "projects_custom_fields" VALIDATE CONSTRAINT "projects_custom_fields_field_type_check";

ALTER TABLE "projects_custom_module_fields" DROP CONSTRAINT IF EXISTS "projects_custom_module_fields_field_type_check";
ALTER TABLE "projects_custom_module_fields" ADD CONSTRAINT "projects_custom_module_fields_field_type_check"
  CHECK ("field_type" IN ('text', 'textarea', 'number', 'decimal', 'boolean', 'date', 'select', 'multi-select', 'user', 'url')) NOT VALID;
ALTER TABLE "projects_custom_module_fields" VALIDATE CONSTRAINT "projects_custom_module_fields_field_type_check";

ALTER TABLE "projects_daemon_commands" DROP CONSTRAINT IF EXISTS "projects_daemon_commands_status_check";
ALTER TABLE "projects_daemon_commands" ADD CONSTRAINT "projects_daemon_commands_status_check"
  CHECK ("status" IN ('pending', 'acknowledged', 'running', 'succeeded', 'failed', 'busy', 'cancelled', 'expired')) NOT VALID;
ALTER TABLE "projects_daemon_commands" VALIDATE CONSTRAINT "projects_daemon_commands_status_check";

ALTER TABLE "projects_decisions" DROP CONSTRAINT IF EXISTS "projects_decisions_status_check";
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_status_check"
  CHECK ("status" IN ('proposed', 'accepted', 'rejected', 'superseded')) NOT VALID;
ALTER TABLE "projects_decisions" VALIDATE CONSTRAINT "projects_decisions_status_check";

ALTER TABLE "projects_decision_references" DROP CONSTRAINT IF EXISTS "projects_decision_references_target_type_check";
ALTER TABLE "projects_decision_references" ADD CONSTRAINT "projects_decision_references_target_type_check"
  CHECK ("target_type" IN ('plan', 'plan-document', 'phase', 'brief', 'issue', 'goal', 'doc', 'software-entity', 'code-path', 'pull-request', 'decision', 'execution', 'report', 'release')) NOT VALID;
ALTER TABLE "projects_decision_references" VALIDATE CONSTRAINT "projects_decision_references_target_type_check";

ALTER TABLE "projects_delivery_events" DROP CONSTRAINT IF EXISTS "projects_delivery_events_actor_type_check";
ALTER TABLE "projects_delivery_events" ADD CONSTRAINT "projects_delivery_events_actor_type_check"
  CHECK ("actor_type" IN ('user', 'execution', 'system')) NOT VALID;
ALTER TABLE "projects_delivery_events" VALIDATE CONSTRAINT "projects_delivery_events_actor_type_check";

ALTER TABLE "projects_delivery_events" DROP CONSTRAINT IF EXISTS "projects_delivery_events_event_type_check";
ALTER TABLE "projects_delivery_events" ADD CONSTRAINT "projects_delivery_events_event_type_check"
  CHECK ("event_type" IN ('run.created', 'run.status-changed', 'run.completed', 'delivery.finalized', 'delivery.issue-lifecycle-retried', 'delivery.resume-requested', 'execution.interrupted', 'run.failed', 'step.created', 'step.status-changed', 'brief.created', 'brief.dispatched', 'execution.created', 'execution.continued', 'execution.delegated', 'execution.runtime-attribution-changed', 'execution.started', 'execution.stage-changed', 'execution.completed', 'execution.failed', 'execution.canceled', 'execution.quota-exhausted', 'execution.killed', 'execution.accepted', 'report.submitted', 'report.finalized', 'report.superseded', 'decision.created', 'decision.accepted', 'decision.rejected', 'decision.superseded', 'verification.created', 'verification.passed', 'verification.failed', 'verification.skipped', 'development-link.created', 'task.created', 'task.status-changed', 'tasks.synced', 'archive.accessed', 'delegation-token.issued', 'delegation-token.rotated', 'delegation-token.revoked', 'execution.reconciliation-finding', 'execution-policy.allowed', 'execution-policy.refused')) NOT VALID;
ALTER TABLE "projects_delivery_events" VALIDATE CONSTRAINT "projects_delivery_events_event_type_check";

ALTER TABLE "projects_delivery_events" DROP CONSTRAINT IF EXISTS "projects_delivery_events_subject_type_check";
ALTER TABLE "projects_delivery_events" ADD CONSTRAINT "projects_delivery_events_subject_type_check"
  CHECK ("subject_type" IN ('run', 'step', 'brief', 'execution', 'report', 'decision', 'verification', 'development-link', 'task', 'delegation-token')) NOT VALID;
ALTER TABLE "projects_delivery_events" VALIDATE CONSTRAINT "projects_delivery_events_subject_type_check";

ALTER TABLE "projects_deployments" DROP CONSTRAINT IF EXISTS "projects_deployments_status_check";
ALTER TABLE "projects_deployments" ADD CONSTRAINT "projects_deployments_status_check"
  CHECK ("status" IN ('started', 'succeeded', 'failed', 'rolled-back')) NOT VALID;
ALTER TABLE "projects_deployments" VALIDATE CONSTRAINT "projects_deployments_status_check";

ALTER TABLE "development_link_suppressions" DROP CONSTRAINT IF EXISTS "development_link_suppressions_kind_check";
ALTER TABLE "development_link_suppressions" ADD CONSTRAINT "development_link_suppressions_kind_check"
  CHECK ("kind" IN ('branch', 'pull-request', 'commit', 'deploy', 'deployment')) NOT VALID;
ALTER TABLE "development_link_suppressions" VALIDATE CONSTRAINT "development_link_suppressions_kind_check";

ALTER TABLE "projects_docs_pages" DROP CONSTRAINT IF EXISTS "projects_docs_pages_unit_kind_check";
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_unit_kind_check"
  CHECK ("unit_kind" IS NULL OR "unit_kind" IN ('overview', 'architecture', 'module', 'endpoint', 'data-model', 'symbol', 'component', 'cli-command', 'config', 'error', 'event', 'job', 'concept', 'how-to', 'decision', 'feature', 'workflow', 'business-rule', 'integration', 'sdk-resource', 'sdk-method', 'metric', 'analytics-report', 'ui-surface', 'permissions', 'runbook', 'quickstart', 'message')) NOT VALID;
ALTER TABLE "projects_docs_pages" VALIDATE CONSTRAINT "projects_docs_pages_unit_kind_check";

ALTER TABLE "projects_docs_pages" DROP CONSTRAINT IF EXISTS "projects_docs_pages_visibility_check";
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_visibility_check"
  CHECK ("visibility" IN ('internal', 'customer')) NOT VALID;
ALTER TABLE "projects_docs_pages" VALIDATE CONSTRAINT "projects_docs_pages_visibility_check";

ALTER TABLE "projects_docs_publications" DROP CONSTRAINT IF EXISTS "projects_docs_publications_visibility_check";
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_visibility_check"
  CHECK ("visibility" IN ('internal', 'customer')) NOT VALID;
ALTER TABLE "projects_docs_publications" VALIDATE CONSTRAINT "projects_docs_publications_visibility_check";

ALTER TABLE "projects_docs_revisions" DROP CONSTRAINT IF EXISTS "projects_docs_revisions_state_check";
ALTER TABLE "projects_docs_revisions" ADD CONSTRAINT "projects_docs_revisions_state_check"
  CHECK ("state" IN ('draft', 'published', 'superseded', 'discarded')) NOT VALID;
ALTER TABLE "projects_docs_revisions" VALIDATE CONSTRAINT "projects_docs_revisions_state_check";

ALTER TABLE "projects_docs_sections" DROP CONSTRAINT IF EXISTS "projects_docs_sections_visibility_check";
ALTER TABLE "projects_docs_sections" ADD CONSTRAINT "projects_docs_sections_visibility_check"
  CHECK ("visibility" IN ('internal', 'customer')) NOT VALID;
ALTER TABLE "projects_docs_sections" VALIDATE CONSTRAINT "projects_docs_sections_visibility_check";

ALTER TABLE "projects_executions" DROP CONSTRAINT IF EXISTS "projects_executions_status_check";
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_status_check"
  CHECK ("status" IN ('queued', 'running', 'completed', 'failed', 'canceled', 'quota-exhausted', 'killed', 'interrupted')) NOT VALID;
ALTER TABLE "projects_executions" VALIDATE CONSTRAINT "projects_executions_status_check";

ALTER TABLE "projects_execution_notices" DROP CONSTRAINT IF EXISTS "projects_execution_notices_kind_check";
ALTER TABLE "projects_execution_notices" ADD CONSTRAINT "projects_execution_notices_kind_check"
  CHECK ("kind" IN ('child.connected', 'child.unconfirmed', 'child.exited', 'child.lost', 'child.report', 'child.report-ready', 'child.question', 'scope.violation', 'route.suspended', 'route.restored', 'policy.model-denied', 'usage.budget-warning', 'decision.blocked', 'brief.changed')) NOT VALID;
ALTER TABLE "projects_execution_notices" VALIDATE CONSTRAINT "projects_execution_notices_kind_check";

ALTER TABLE "projects_execution_reports" DROP CONSTRAINT IF EXISTS "projects_execution_reports_kind_check";
ALTER TABLE "projects_execution_reports" ADD CONSTRAINT "projects_execution_reports_kind_check"
  CHECK ("kind" IN ('orchestration', 'implementation', 'review', 'research', 'design', 'plan', 'other', 'verification', 'documentation', 'investigation', 'handoff', 'recovery', 'general', 'migration', 'performance', 'security-review')) NOT VALID;
ALTER TABLE "projects_execution_reports" VALIDATE CONSTRAINT "projects_execution_reports_kind_check";

ALTER TABLE "projects_execution_reports" DROP CONSTRAINT IF EXISTS "projects_execution_reports_status_check";
ALTER TABLE "projects_execution_reports" ADD CONSTRAINT "projects_execution_reports_status_check"
  CHECK ("status" IN ('partial', 'final', 'superseded')) NOT VALID;
ALTER TABLE "projects_execution_reports" VALIDATE CONSTRAINT "projects_execution_reports_status_check";

ALTER TABLE "projects_execution_runtime_bindings" DROP CONSTRAINT IF EXISTS "projects_execution_runtime_bindings_runtime_status_check";
ALTER TABLE "projects_execution_runtime_bindings" ADD CONSTRAINT "projects_execution_runtime_bindings_runtime_status_check"
  CHECK ("runtime_status" IN ('pending', 'starting', 'connected', 'running', 'exited', 'lost', 'startup_failed', 'cancelled', 'completed', 'failed', 'canceled')) NOT VALID;
ALTER TABLE "projects_execution_runtime_bindings" VALIDATE CONSTRAINT "projects_execution_runtime_bindings_runtime_status_check";

ALTER TABLE "projects_execution_runtime_projections" DROP CONSTRAINT IF EXISTS "projects_execution_runtime_projections_native_session_state_check";
ALTER TABLE "projects_execution_runtime_projections" ADD CONSTRAINT "projects_execution_runtime_projections_native_session_state_check"
  CHECK ("native_session_state" IS NULL OR "native_session_state" IN ('starting', 'active', 'awaiting-input', 'idle', 'ended', 'unknown')) NOT VALID;
ALTER TABLE "projects_execution_runtime_projections" VALIDATE CONSTRAINT "projects_execution_runtime_projections_native_session_state_check";

ALTER TABLE "projects_goals" DROP CONSTRAINT IF EXISTS "projects_goals_status_check";
ALTER TABLE "projects_goals" ADD CONSTRAINT "projects_goals_status_check"
  CHECK ("status" IN ('open', 'completed', 'canceled')) NOT VALID;
ALTER TABLE "projects_goals" VALIDATE CONSTRAINT "projects_goals_status_check";

ALTER TABLE "projects_goal_acceptance_criteria" DROP CONSTRAINT IF EXISTS "projects_goal_acceptance_criteria_status_check";
ALTER TABLE "projects_goal_acceptance_criteria" ADD CONSTRAINT "projects_goal_acceptance_criteria_status_check"
  CHECK ("status" IN ('pending', 'passed', 'failed', 'waived')) NOT VALID;
ALTER TABLE "projects_goal_acceptance_criteria" VALIDATE CONSTRAINT "projects_goal_acceptance_criteria_status_check";

ALTER TABLE "projects_goal_custom_fields" DROP CONSTRAINT IF EXISTS "projects_goal_custom_fields_field_type_check";
ALTER TABLE "projects_goal_custom_fields" ADD CONSTRAINT "projects_goal_custom_fields_field_type_check"
  CHECK ("field_type" IN ('text', 'textarea', 'number', 'decimal', 'boolean', 'date', 'select', 'multi-select', 'user', 'url')) NOT VALID;
ALTER TABLE "projects_goal_custom_fields" VALIDATE CONSTRAINT "projects_goal_custom_fields_field_type_check";

ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_kind_check";
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_kind_check"
  CHECK ("kind" IN ('core', 'rule', 'guide', 'harness-guide', 'model-guide', 'reference', 'template', 'preference', 'skill', 'troubleshooting')) NOT VALID;
ALTER TABLE "guidance_artifacts" VALIDATE CONSTRAINT "guidance_artifacts_kind_check";

ALTER TABLE "projects_harness_sessions" DROP CONSTRAINT IF EXISTS "projects_harness_sessions_status_check";
ALTER TABLE "projects_harness_sessions" ADD CONSTRAINT "projects_harness_sessions_status_check"
  CHECK ("status" IN ('active', 'completed')) NOT VALID;
ALTER TABLE "projects_harness_sessions" VALIDATE CONSTRAINT "projects_harness_sessions_status_check";

ALTER TABLE "projects_issues" DROP CONSTRAINT IF EXISTS "projects_issues_work_kind_check";
ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_work_kind_check"
  CHECK ("work_kind" IS NULL OR "work_kind" IN ('cleanup', 'refactor', 'documentation', 'testing', 'performance', 'security', 'infrastructure', 'migration', 'design', 'investigation')) NOT VALID;
ALTER TABLE "projects_issues" VALIDATE CONSTRAINT "projects_issues_work_kind_check";

ALTER TABLE "projects_acceptance_criteria" DROP CONSTRAINT IF EXISTS "projects_acceptance_criteria_status_check";
ALTER TABLE "projects_acceptance_criteria" ADD CONSTRAINT "projects_acceptance_criteria_status_check"
  CHECK ("status" IN ('pending', 'passed', 'failed', 'waived')) NOT VALID;
ALTER TABLE "projects_acceptance_criteria" VALIDATE CONSTRAINT "projects_acceptance_criteria_status_check";

ALTER TABLE "projects_issue_dependencies" DROP CONSTRAINT IF EXISTS "projects_issue_dependencies_type_check";
ALTER TABLE "projects_issue_dependencies" ADD CONSTRAINT "projects_issue_dependencies_type_check"
  CHECK ("type" IN ('finish-to-start', 'start-to-start', 'finish-to-finish', 'start-to-finish')) NOT VALID;
ALTER TABLE "projects_issue_dependencies" VALIDATE CONSTRAINT "projects_issue_dependencies_type_check";

ALTER TABLE "projects_issue_relations" DROP CONSTRAINT IF EXISTS "projects_issue_relations_type_check";
ALTER TABLE "projects_issue_relations" ADD CONSTRAINT "projects_issue_relations_type_check"
  CHECK ("type" IN ('relates-to', 'duplicates', 'blocks')) NOT VALID;
ALTER TABLE "projects_issue_relations" VALIDATE CONSTRAINT "projects_issue_relations_type_check";

ALTER TABLE "projects_plans" DROP CONSTRAINT IF EXISTS "projects_plans_kind_check";
ALTER TABLE "projects_plans" ADD CONSTRAINT "projects_plans_kind_check"
  CHECK ("kind" IN ('plan', 'issue-plan', 'exploration', 'project', 'goal-plan', 'implementation')) NOT VALID;
ALTER TABLE "projects_plans" VALIDATE CONSTRAINT "projects_plans_kind_check";

ALTER TABLE "projects_plans" DROP CONSTRAINT IF EXISTS "projects_plans_status_check";
ALTER TABLE "projects_plans" ADD CONSTRAINT "projects_plans_status_check"
  CHECK ("status" IS NULL OR "status" IN ('draft', 'active', 'superseded', 'completed')) NOT VALID;
ALTER TABLE "projects_plans" VALIDATE CONSTRAINT "projects_plans_status_check";

ALTER TABLE "projects_plan_documents" DROP CONSTRAINT IF EXISTS "projects_plan_documents_kind_check";
ALTER TABLE "projects_plan_documents" ADD CONSTRAINT "projects_plan_documents_kind_check"
  CHECK ("kind" IN ('runbook', 'guidance', 'research', 'verification', 'reference', 'other')) NOT VALID;
ALTER TABLE "projects_plan_documents" VALIDATE CONSTRAINT "projects_plan_documents_kind_check";

ALTER TABLE "projects_plan_feedback" DROP CONSTRAINT IF EXISTS "projects_plan_feedback_kind_check";
ALTER TABLE "projects_plan_feedback" ADD CONSTRAINT "projects_plan_feedback_kind_check"
  CHECK ("kind" IN ('decision', 'comment')) NOT VALID;
ALTER TABLE "projects_plan_feedback" VALIDATE CONSTRAINT "projects_plan_feedback_kind_check";

ALTER TABLE "projects_plan_phases" DROP CONSTRAINT IF EXISTS "projects_plan_phases_status_check";
ALTER TABLE "projects_plan_phases" ADD CONSTRAINT "projects_plan_phases_status_check"
  CHECK ("status" IN ('planned', 'active', 'done', 'canceled')) NOT VALID;
ALTER TABLE "projects_plan_phases" VALIDATE CONSTRAINT "projects_plan_phases_status_check";

ALTER TABLE "preference_audits" DROP CONSTRAINT IF EXISTS "preference_audits_scope_type_check";
ALTER TABLE "preference_audits" ADD CONSTRAINT "preference_audits_scope_type_check"
  CHECK ("scope_type" IN ('organization', 'team', 'project', 'user')) NOT VALID;
ALTER TABLE "preference_audits" VALIDATE CONSTRAINT "preference_audits_scope_type_check";

ALTER TABLE "projects_project_custom_fields" DROP CONSTRAINT IF EXISTS "projects_project_custom_fields_field_type_check";
ALTER TABLE "projects_project_custom_fields" ADD CONSTRAINT "projects_project_custom_fields_field_type_check"
  CHECK ("field_type" IN ('text', 'textarea', 'number', 'decimal', 'boolean', 'date', 'select', 'multi-select', 'user', 'url')) NOT VALID;
ALTER TABLE "projects_project_custom_fields" VALIDATE CONSTRAINT "projects_project_custom_fields_field_type_check";

ALTER TABLE "projects_reactions" DROP CONSTRAINT IF EXISTS "projects_reactions_subject_type_check";
ALTER TABLE "projects_reactions" ADD CONSTRAINT "projects_reactions_subject_type_check"
  CHECK ("subject_type" IN ('issue_comment', 'status_update', 'status_update_comment', 'discussion_post')) NOT VALID;
ALTER TABLE "projects_reactions" VALIDATE CONSTRAINT "projects_reactions_subject_type_check";

ALTER TABLE "projects_releases" DROP CONSTRAINT IF EXISTS "projects_releases_status_check";
ALTER TABLE "projects_releases" ADD CONSTRAINT "projects_releases_status_check"
  CHECK ("status" IN ('draft', 'candidate', 'released', 'withdrawn')) NOT VALID;
ALTER TABLE "projects_releases" VALIDATE CONSTRAINT "projects_releases_status_check";

ALTER TABLE "projects_resource_pins" DROP CONSTRAINT IF EXISTS "projects_resource_pins_kind_check";
ALTER TABLE "projects_resource_pins" ADD CONSTRAINT "projects_resource_pins_kind_check"
  CHECK ("kind" IN ('internal', 'external-link', 'attachment')) NOT VALID;
ALTER TABLE "projects_resource_pins" VALIDATE CONSTRAINT "projects_resource_pins_kind_check";

ALTER TABLE "projects_resource_pins" DROP CONSTRAINT IF EXISTS "projects_resource_pins_target_type_check";
ALTER TABLE "projects_resource_pins" ADD CONSTRAINT "projects_resource_pins_target_type_check"
  CHECK ("target_type" IS NULL OR "target_type" IN ('issue', 'goal', 'project', 'plan', 'software-entity')) NOT VALID;
ALTER TABLE "projects_resource_pins" VALIDATE CONSTRAINT "projects_resource_pins_target_type_check";

ALTER TABLE "projects_review_findings" DROP CONSTRAINT IF EXISTS "projects_review_findings_category_check";
ALTER TABLE "projects_review_findings" ADD CONSTRAINT "projects_review_findings_category_check"
  CHECK ("category" IN ('incorrect-implementation', 'missing-requirement', 'missing-test', 'regression', 'security', 'contract-violation', 'scope-violation', 'missing-docs', 'wrong-assumption', 'environment', 'maintainability')) NOT VALID;
ALTER TABLE "projects_review_findings" VALIDATE CONSTRAINT "projects_review_findings_category_check";

ALTER TABLE "projects_runs" DROP CONSTRAINT IF EXISTS "projects_runs_status_check";
ALTER TABLE "projects_runs" ADD CONSTRAINT "projects_runs_status_check"
  CHECK ("status" IN ('proposed', 'planning', 'ready', 'implementing', 'verifying', 'blocked', 'completed', 'canceled', 'failed')) NOT VALID;
ALTER TABLE "projects_runs" VALIDATE CONSTRAINT "projects_runs_status_check";

ALTER TABLE "projects_run_dependencies" DROP CONSTRAINT IF EXISTS "projects_run_dependencies_from_type_check";
ALTER TABLE "projects_run_dependencies" ADD CONSTRAINT "projects_run_dependencies_from_type_check"
  CHECK ("from_type" IN ('step', 'brief')) NOT VALID;
ALTER TABLE "projects_run_dependencies" VALIDATE CONSTRAINT "projects_run_dependencies_from_type_check";

ALTER TABLE "projects_run_dependencies" DROP CONSTRAINT IF EXISTS "projects_run_dependencies_to_type_check";
ALTER TABLE "projects_run_dependencies" ADD CONSTRAINT "projects_run_dependencies_to_type_check"
  CHECK ("to_type" IN ('step', 'brief')) NOT VALID;
ALTER TABLE "projects_run_dependencies" VALIDATE CONSTRAINT "projects_run_dependencies_to_type_check";

ALTER TABLE "projects_run_steps" DROP CONSTRAINT IF EXISTS "projects_run_steps_kind_check";
ALTER TABLE "projects_run_steps" ADD CONSTRAINT "projects_run_steps_kind_check"
  CHECK ("kind" IS NULL OR "kind" IN ('plan', 'research', 'implement', 'fix', 'verify', 'review', 'integrate', 'handoff', 'group', 'gate')) NOT VALID;
ALTER TABLE "projects_run_steps" VALIDATE CONSTRAINT "projects_run_steps_kind_check";

ALTER TABLE "projects_run_steps" DROP CONSTRAINT IF EXISTS "projects_run_steps_status_check";
ALTER TABLE "projects_run_steps" ADD CONSTRAINT "projects_run_steps_status_check"
  CHECK ("status" IN ('planned', 'ready', 'running', 'blocked', 'completed', 'canceled')) NOT VALID;
ALTER TABLE "projects_run_steps" VALIDATE CONSTRAINT "projects_run_steps_status_check";

ALTER TABLE "projects_run_tasks" DROP CONSTRAINT IF EXISTS "projects_run_tasks_status_check";
ALTER TABLE "projects_run_tasks" ADD CONSTRAINT "projects_run_tasks_status_check"
  CHECK ("status" IN ('pending', 'in-progress', 'blocked', 'completed', 'canceled', 'skipped')) NOT VALID;
ALTER TABLE "projects_run_tasks" VALIDATE CONSTRAINT "projects_run_tasks_status_check";

ALTER TABLE "projects_run_task_attempts" DROP CONSTRAINT IF EXISTS "projects_run_task_attempts_status_check";
ALTER TABLE "projects_run_task_attempts" ADD CONSTRAINT "projects_run_task_attempts_status_check"
  CHECK ("status" IN ('pending', 'in-progress', 'blocked', 'completed', 'canceled', 'skipped', 'failed')) NOT VALID;
ALTER TABLE "projects_run_task_attempts" VALIDATE CONSTRAINT "projects_run_task_attempts_status_check";

ALTER TABLE "projects_runtime_events" DROP CONSTRAINT IF EXISTS "projects_runtime_events_kind_check";
ALTER TABLE "projects_runtime_events" ADD CONSTRAINT "projects_runtime_events_kind_check"
  CHECK ("kind" IN ('session.started', 'session.idle', 'session.ended', 'turn.started', 'turn.completed', 'turn.failed', 'turn.cancelled', 'model.started', 'model.completed', 'model.failed', 'tool.started', 'tool.completed', 'tool.failed', 'approval.requested', 'approval.decided', 'quota.exhausted', 'compaction.started', 'compaction.completed', 'subagent.started', 'subagent.completed', 'observer.heartbeat', 'observer.warning')) NOT VALID;
ALTER TABLE "projects_runtime_events" VALIDATE CONSTRAINT "projects_runtime_events_kind_check";

ALTER TABLE "projects_saved_views" DROP CONSTRAINT IF EXISTS "projects_saved_views_scope_type_check";
ALTER TABLE "projects_saved_views" ADD CONSTRAINT "projects_saved_views_scope_type_check"
  CHECK ("scope_type" IN ('tenant', 'project', 'initiative', 'team')) NOT VALID;
ALTER TABLE "projects_saved_views" VALIDATE CONSTRAINT "projects_saved_views_scope_type_check";

ALTER TABLE "projects_saved_views" DROP CONSTRAINT IF EXISTS "projects_saved_views_subject_type_check";
ALTER TABLE "projects_saved_views" ADD CONSTRAINT "projects_saved_views_subject_type_check"
  CHECK ("subject_type" IN ('issue', 'project', 'initiative')) NOT VALID;
ALTER TABLE "projects_saved_views" VALIDATE CONSTRAINT "projects_saved_views_subject_type_check";

ALTER TABLE "projects_saved_views" DROP CONSTRAINT IF EXISTS "projects_saved_views_visibility_check";
ALTER TABLE "projects_saved_views" ADD CONSTRAINT "projects_saved_views_visibility_check"
  CHECK ("visibility" IN ('personal', 'shared')) NOT VALID;
ALTER TABLE "projects_saved_views" VALIDATE CONSTRAINT "projects_saved_views_visibility_check";

ALTER TABLE "projects_software_bindings" DROP CONSTRAINT IF EXISTS "projects_software_bindings_kind_check";
ALTER TABLE "projects_software_bindings" ADD CONSTRAINT "projects_software_bindings_kind_check"
  CHECK ("kind" IN ('path', 'symbol', 'http-route', 'database-object', 'event', 'queue', 'package', 'deployment-unit')) NOT VALID;
ALTER TABLE "projects_software_bindings" VALIDATE CONSTRAINT "projects_software_bindings_kind_check";

ALTER TABLE "projects_software_entities" DROP CONSTRAINT IF EXISTS "projects_software_entities_confidence_check";
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_confidence_check"
  CHECK ("confidence" IN ('high', 'medium', 'low')) NOT VALID;
ALTER TABLE "projects_software_entities" VALIDATE CONSTRAINT "projects_software_entities_confidence_check";

ALTER TABLE "projects_software_entities" DROP CONSTRAINT IF EXISTS "projects_software_entities_kind_check";
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_kind_check"
  CHECK ("kind" IN ('system', 'capability', 'setting', 'lifecycle', 'application', 'area', 'subsystem', 'feature', 'module', 'component', 'service', 'api-resource', 'data-model', 'workflow', 'business-rule', 'worker', 'ui-surface', 'integration', 'package')) NOT VALID;
ALTER TABLE "projects_software_entities" VALIDATE CONSTRAINT "projects_software_entities_kind_check";

ALTER TABLE "projects_software_entities" DROP CONSTRAINT IF EXISTS "projects_software_entities_review_state_check";
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_review_state_check"
  CHECK ("review_state" IN ('proposed', 'accepted')) NOT VALID;
ALTER TABLE "projects_software_entities" VALIDATE CONSTRAINT "projects_software_entities_review_state_check";

ALTER TABLE "projects_software_entities" DROP CONSTRAINT IF EXISTS "projects_software_entities_verification_state_check";
ALTER TABLE "projects_software_entities" ADD CONSTRAINT "projects_software_entities_verification_state_check"
  CHECK ("verification_state" IN ('inferred', 'observed', 'confirmed')) NOT VALID;
ALTER TABLE "projects_software_entities" VALIDATE CONSTRAINT "projects_software_entities_verification_state_check";

ALTER TABLE "projects_verifications" DROP CONSTRAINT IF EXISTS "projects_verifications_kind_check";
ALTER TABLE "projects_verifications" ADD CONSTRAINT "projects_verifications_kind_check"
  CHECK ("kind" IN ('typecheck', 'lint', 'unit-test', 'integration-test', 'build', 'migration', 'runtime', 'ui', 'security', 'manual-review', 'standards-check')) NOT VALID;
ALTER TABLE "projects_verifications" VALIDATE CONSTRAINT "projects_verifications_kind_check";

ALTER TABLE "projects_verifications" DROP CONSTRAINT IF EXISTS "projects_verifications_status_check";
ALTER TABLE "projects_verifications" ADD CONSTRAINT "projects_verifications_status_check"
  CHECK ("status" IN ('pending', 'running', 'passed', 'failed', 'could-not-run', 'skipped', 'waived')) NOT VALID;
ALTER TABLE "projects_verifications" VALIDATE CONSTRAINT "projects_verifications_status_check";

ALTER TABLE "work_item_development_links" DROP CONSTRAINT IF EXISTS "work_item_development_links_kind_check";
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_kind_check"
  CHECK ("kind" IN ('branch', 'pull-request', 'commit', 'deploy', 'deployment', 'adoption')) NOT VALID;
ALTER TABLE "work_item_development_links" VALIDATE CONSTRAINT "work_item_development_links_kind_check";

ALTER TABLE "work_item_development_links" DROP CONSTRAINT IF EXISTS "work_item_development_links_state_check";
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_state_check"
  CHECK ("state" IS NULL OR "state" IN ('open', 'merged', 'closed', 'succeeded', 'failed')) NOT VALID;
ALTER TABLE "work_item_development_links" VALIDATE CONSTRAINT "work_item_development_links_state_check";
