/**
 * Database CHECK constraints for state-like text columns.
 *
 * Each entry names the one Zod enum (or `as const` list) that owns the
 * column's values. Migrations that add or change these constraints are
 * generated from this list with `pnpm --filter @876/projects-api
 * db:state-checks <table.column ...>`, so the database and the code never
 * disagree; `state-checks.integration.test.ts` compares every entry with the
 * live constraint. When an owning enum changes, regenerate the entry's SQL into
 * a new migration.
 */
import { AGENT_ACTIVITY_KINDS } from '@876/projects/agent-activity'
import {
  checksRollupSchema,
  pullRequestCheckKindSchema,
  pullRequestCheckStateSchema,
  pullRequestMergeableStateSchema,
  pullRequestPreviewStateSchema,
  pullRequestReviewerKindSchema,
  pullRequestReviewerStateSchema,
  pullRequestStateSchema,
  reviewRollupSchema,
} from '@876/projects/code'
import {
  DOCS_UNIT_KINDS,
  PLAN_DOCUMENT_KINDS,
  RESOURCE_PIN_KINDS,
  agentArtifactCaptureStatusSchema,
  agentArtifactRedactionStatusSchema,
  agentTranscriptScopeSchema,
  aiCatalogExternalRefEntityTypeSchema,
  aiHarnessKindSchema,
  aiHarnessStatusSchema,
  aiOrganizationStatusSchema,
  aiOrganizationTypeSchema,
  aiRouteKindSchema,
  aiRouteStatusSchema,
  captureStatusSchema,
  childResultVisibilitySchema,
  coordinationSubjectTypeSchema,
  criterionStatusSchema,
  daemonCommandKindSchema,
  daemonCommandStatusSchema,
  decisionKindSchema,
  decisionStatusSchema,
  decisionTargetTypeSchema,
  delegationAccessRequestStatusSchema,
  delegationScopeRoleSchema,
  deliveryEventActorTypeSchema,
  deliveryEventSubjectTypeSchema,
  deliveryEventTypeSchema,
  dependencyNodeTypeSchema,
  developmentLinkKindSchema,
  docsActorKindSchema,
  docsRevisionStateSchema,
  docsVisibilitySchema,
  executionItemKindSchema,
  executionItemStatusSchema,
  executionNoticeKindSchema,
  executionReportKindSchema,
  executionReportStatusSchema,
  executionStatusSchema,
  harnessSessionStatusSchema,
  issueDependencyTypeSchema,
  issueRelationTypeSchema,
  machineCommandKindSchema,
  machineRoleSchema,
  modelOrganizationRoleSchema,
  planAssociationTargetTypeSchema,
  planFeedbackKindSchema,
  planPhaseStatusSchema,
  planStatusSchema,
  planSupersedeTargetTypeSchema,
  projectSourceKindSchema,
  repositoryChangedPathStatusSchema,
  resourcePinInternalTargetTypeSchema,
  runDocsStatusSchema,
  runStatusSchema,
  runTaskAttemptStatusSchema,
  savedViewScopeTypeSchema,
  savedViewSubjectTypeSchema,
  savedViewVisibilitySchema,
  softwareBindingKindSchema,
  softwareConfidenceSchema,
  softwareEntityKindSchema,
  softwareEntityLinkDocsStatusSchema,
  softwareLinkSubjectSchema,
  softwareReviewStateSchema,
  softwareVerificationStateSchema,
  stepKindSchema,
  stepStatusSchema,
  taskStatusSchema,
  checkStatusSchema,
  releaseStatusSchema,
  verificationKindSchema,
  verificationSubjectTypeSchema,
  workKindSchema,
  verificationStatusSchema,
} from '@876/projects/contracts'
import {
  guidanceArtifactStatusSchema,
  guidanceKindSchema,
} from '@876/projects/guidance'
import { preferenceScopeTypeSchema } from '@876/projects/preferences'
import { findingCategorySchema } from '@876/projects/reviews'
import { nativeSessionStateSchema } from '@876/projects/runtime/display-state'
import { runtimeEventKindSchema } from '@876/projects/runtime/envelope'
import { bindingSyncStatusSchema } from '@876/projects/teams'
import {
  aiCatalogSourceTypeSchema,
  aiCatalogSyncRunStatusSchema,
} from '../modules/ai-catalog/ai-catalog.schemas.js'
import {
  automationSubjectTypeSchema,
  automationTriggerSchema,
} from '../modules/automation/automation.schemas.js'
import { projectEventLinkKindSchema } from '../modules/calendar/calendar.schemas.js'
import {
  githubWebhookEventKindSchema,
  githubWebhookReceiptStatusSchema,
  githubWorkspaceInstallationStateSchema,
} from '../modules/code/code.events.js'
import { commentActorTypeSchema } from '../modules/comments/comments.schemas.js'
import { executionRuntimeBindingStatusSchema } from '../modules/delivery/delivery.schemas.js'
import {
  workItemDevelopmentLinkKindSchema,
  workItemDevelopmentLinkStateSchema,
} from '../modules/development-links/development-links.schemas.js'
import { docsPageLinkTargetTypeSchema } from '../modules/docs/docs.schemas.js'
import {
  externalPublicationStatusSchema,
  externalWorkItemLinkKindSchema,
} from '../modules/external-work-items/github-change-set.schemas.js'
import {
  externalImportLinkKindSchema,
  importFetchStatusSchema,
  importJobRowKindSchema,
  importJobRowStatusSchema,
  importJobStatusSchema,
} from '../modules/imports/imports.schemas.js'
import {
  issueEventActorTypeSchema,
  issueEventTypeSchema,
} from '../modules/issues/issues.schemas.js'
import {
  planDbKindSchema,
  planRevisionActorKindSchema,
} from '../modules/plans/plans.schemas.js'
import { reactionSubjectTypeSchema } from '../modules/reactions/reactions.schemas.js'
import {
  CHANGE_CATEGORIES,
  DEPLOYMENT_STATUSES,
} from '../modules/releases/releases.schemas.js'
import { reconciliationObligationStatusSchema } from '../modules/software/software.obligation-repository.js'
import { teamAuditEventTypeSchema } from '../modules/teams/teams.schemas.js'
import { projectTemplateKindSchema } from '../modules/templates/templates.schemas.js'
import { webhookDeliveryStatusSchema } from '../modules/webhooks/webhooks.schemas.js'
import { goalEventTypeSchema } from '../modules/work-structure/goal-details.schemas.js'
import {
  customFieldTypeSchema,
  goalStatusSchema,
} from '../modules/work-structure/work-structure.schemas.js'
import { localWorkKindSchema } from '../providers/work/local.repository.js'

export type StateCheck = {
  /** Prisma `Model.field`, for messages. */
  field: string
  table: string
  column: string
  nullable: boolean
  values: readonly string[]
}

type Owner = readonly string[] | { readonly options: readonly string[] }

function check(
  field: string,
  table: string,
  column: string,
  owner: Owner,
  nullable = false
): StateCheck {
  const values = 'options' in owner ? owner.options : owner
  return { field, table, column, nullable, values: [...values] }
}

const NULL = true

export const STATE_CHECKS: readonly StateCheck[] = [
  check('AgentTraceArtifact.captureStatus', 'projects_agent_trace_artifacts', 'capture_status', agentArtifactCaptureStatusSchema),
  check('AgentTraceArtifact.redactionStatus', 'projects_agent_trace_artifacts', 'redaction_status', agentArtifactRedactionStatusSchema),
  check('AgentTranscript.captureStatus', 'projects_agent_transcripts', 'capture_status', agentArtifactCaptureStatusSchema),
  check('AgentTranscript.redactionStatus', 'projects_agent_transcripts', 'redaction_status', agentArtifactRedactionStatusSchema),
  check('AgentTranscript.scope', 'projects_agent_transcripts', 'scope', agentTranscriptScopeSchema),
  check('AiCatalogExternalRef.entityType', 'projects_ai_catalog_external_refs', 'entity_type', aiCatalogExternalRefEntityTypeSchema),
  check('AiCatalogSource.type', 'projects_ai_catalog_sources', 'type', aiCatalogSourceTypeSchema),
  check('AiCatalogSyncRun.status', 'projects_ai_catalog_sync_runs', 'status', aiCatalogSyncRunStatusSchema),
  check('AiHarness.kind', 'projects_ai_harnesses', 'kind', aiHarnessKindSchema, NULL),
  check('AiHarness.status', 'projects_ai_harnesses', 'status', aiHarnessStatusSchema),
  check('AiHarness.verificationStatus', 'projects_ai_harnesses', 'verification_status', verificationStatusSchema),
  check('AiHarnessModel.status', 'projects_ai_harness_models', 'status', aiHarnessStatusSchema),
  check('AiModel.verificationStatus', 'projects_ai_models', 'verification_status', verificationStatusSchema),
  check('AiModelOrganization.role', 'projects_ai_model_organizations', 'role', modelOrganizationRoleSchema),
  check('AiOrganization.status', 'projects_ai_organizations', 'status', aiOrganizationStatusSchema),
  check('AiOrganization.type', 'projects_ai_organizations', 'type', aiOrganizationTypeSchema),
  check('AiOrganization.verificationStatus', 'projects_ai_organizations', 'verification_status', verificationStatusSchema),
  check('AiProviderModel.status', 'projects_ai_provider_models', 'status', aiHarnessStatusSchema),
  check('AiRoute.kind', 'projects_ai_routes', 'kind', aiRouteKindSchema, NULL),
  check('AiRoute.status', 'projects_ai_routes', 'status', aiRouteStatusSchema),
  check('AutomationEvent.subjectType', 'projects_automation_events', 'subject_type', automationSubjectTypeSchema),
  check('AutomationEvent.type', 'projects_automation_events', 'type', automationTriggerSchema),
  check('Capture.status', 'projects_captures', 'status', captureStatusSchema),
  check('ChangeEntry.category', 'projects_change_entries', 'category', CHANGE_CATEGORIES),
  check('CodePullRequest.checksState', 'code_pull_requests', 'checks_state', checksRollupSchema),
  check('CodePullRequest.mergeableState', 'code_pull_requests', 'mergeable_state', pullRequestMergeableStateSchema, NULL),
  check('CodePullRequest.reviewState', 'code_pull_requests', 'review_state', reviewRollupSchema),
  check('CodePullRequest.state', 'code_pull_requests', 'state', pullRequestStateSchema),
  check('CodePullRequestCheck.kind', 'code_pull_request_checks', 'kind', pullRequestCheckKindSchema),
  check('CodePullRequestCheck.state', 'code_pull_request_checks', 'state', pullRequestCheckStateSchema),
  check('CodePullRequestPreview.state', 'code_pull_request_previews', 'state', pullRequestPreviewStateSchema),
  check('CodePullRequestReviewer.kind', 'code_pull_request_reviewers', 'kind', pullRequestReviewerKindSchema),
  check('CodePullRequestReviewer.state', 'code_pull_request_reviewers', 'state', pullRequestReviewerStateSchema),
  check('Comment.actorType', 'projects_comments', 'actor_type', commentActorTypeSchema, NULL),
  check('CustomField.fieldType', 'projects_custom_fields', 'field_type', customFieldTypeSchema),
  check('CustomModuleField.fieldType', 'projects_custom_module_fields', 'field_type', customFieldTypeSchema),
  check('DaemonCommand.kind', 'projects_daemon_commands', 'kind', daemonCommandKindSchema),
  check('DaemonCommand.status', 'projects_daemon_commands', 'status', daemonCommandStatusSchema),
  check('Decision.kind', 'projects_decisions', 'kind', decisionKindSchema),
  check('Decision.status', 'projects_decisions', 'status', decisionStatusSchema),
  check('DecisionReference.targetType', 'projects_decision_references', 'target_type', decisionTargetTypeSchema),
  check('DelegationAccessRequest.status', 'projects_delegation_access_requests', 'status', delegationAccessRequestStatusSchema),
  check('DelegationToken.scopeRole', 'projects_delegation_tokens', 'scope_role', delegationScopeRoleSchema),
  check('DeliveryEvent.actorType', 'projects_delivery_events', 'actor_type', deliveryEventActorTypeSchema),
  check('DeliveryEvent.eventType', 'projects_delivery_events', 'event_type', deliveryEventTypeSchema),
  check('DeliveryEvent.subjectType', 'projects_delivery_events', 'subject_type', deliveryEventSubjectTypeSchema),
  check('Deployment.status', 'projects_deployments', 'status', DEPLOYMENT_STATUSES),
  check('DevelopmentLinkSuppression.kind', 'development_link_suppressions', 'kind', developmentLinkKindSchema),
  check('DocsPage.unitKind', 'projects_docs_pages', 'unit_kind', DOCS_UNIT_KINDS, NULL),
  check('DocsPage.visibility', 'projects_docs_pages', 'visibility', docsVisibilitySchema),
  check('DocsPageLink.targetType', 'projects_docs_page_links', 'target_type', docsPageLinkTargetTypeSchema),
  check('DocsPublication.publishedByKind', 'projects_docs_publications', 'published_by_kind', docsActorKindSchema, NULL),
  check('DocsPublication.visibility', 'projects_docs_publications', 'visibility', docsVisibilitySchema),
  check('DocsRevision.draftedByKind', 'projects_docs_revisions', 'drafted_by_kind', docsActorKindSchema),
  check('DocsRevision.state', 'projects_docs_revisions', 'state', docsRevisionStateSchema),
  check('DocsSection.visibility', 'projects_docs_sections', 'visibility', docsVisibilitySchema),
  check('DocsTeamspaceGroupBinding.lastSyncStatus', 'projects_docs_teamspace_group_bindings', 'last_sync_status', bindingSyncStatusSchema, NULL),
  check('DocsTeamspaceTeamBinding.lastSyncStatus', 'projects_docs_teamspace_team_bindings', 'last_sync_status', bindingSyncStatusSchema, NULL),
  check('Execution.sessionActivityKind', 'projects_executions', 'session_activity_kind', AGENT_ACTIVITY_KINDS, NULL),
  check('Execution.status', 'projects_executions', 'status', executionStatusSchema),
  check('ExecutionItem.kind', 'projects_execution_items', 'kind', executionItemKindSchema),
  check('ExecutionItem.status', 'projects_execution_items', 'status', executionItemStatusSchema),
  check('ExecutionNotice.kind', 'projects_execution_notices', 'kind', executionNoticeKindSchema),
  check('ExecutionReport.kind', 'projects_execution_reports', 'kind', executionReportKindSchema),
  check('ExecutionReport.status', 'projects_execution_reports', 'status', executionReportStatusSchema),
  check('ExecutionRuntimeBinding.runtimeStatus', 'projects_execution_runtime_bindings', 'runtime_status', executionRuntimeBindingStatusSchema),
  check('ExecutionRuntimeProjection.nativeSessionState', 'projects_execution_runtime_projections', 'native_session_state', nativeSessionStateSchema, NULL),
  check('ExternalImportLink.kind', 'projects_external_import_links', 'kind', externalImportLinkKindSchema),
  check('ExternalPublication.status', 'projects_external_publications', 'status', externalPublicationStatusSchema),
  check('ExternalWorkItemLink.kind', 'projects_external_work_item_links', 'kind', externalWorkItemLinkKindSchema),
  check('GitHubWebhookReceipt.eventKind', 'projects_github_webhook_receipts', 'event_kind', githubWebhookEventKindSchema),
  check('GitHubWebhookReceipt.status', 'projects_github_webhook_receipts', 'status', githubWebhookReceiptStatusSchema),
  check('GitHubWorkspaceInstallation.state', 'projects_github_workspace_installations', 'state', githubWorkspaceInstallationStateSchema),
  check('Goal.status', 'projects_goals', 'status', goalStatusSchema),
  check('GoalAcceptanceCriterion.status', 'projects_goal_acceptance_criteria', 'status', criterionStatusSchema),
  check('GoalCustomField.fieldType', 'projects_goal_custom_fields', 'field_type', customFieldTypeSchema),
  check('GoalEvent.type', 'projects_goal_events', 'type', goalEventTypeSchema),
  check('GuidanceArtifact.kind', 'guidance_artifacts', 'kind', guidanceKindSchema),
  check('GuidanceArtifact.status', 'guidance_artifacts', 'status', guidanceArtifactStatusSchema),
  check('HarnessSession.status', 'projects_harness_sessions', 'status', harnessSessionStatusSchema),
  check('HistoricalRunReconciliation.originalStatus', 'historical_run_reconciliations', 'original_status', runStatusSchema),
  check('ImportJob.fetchStatus', 'projects_import_jobs', 'fetch_status', importFetchStatusSchema, NULL),
  check('ImportJob.status', 'projects_import_jobs', 'status', importJobStatusSchema),
  check('ImportJobRow.kind', 'projects_import_job_rows', 'kind', importJobRowKindSchema),
  check('ImportJobRow.status', 'projects_import_job_rows', 'status', importJobRowStatusSchema),
  check('Issue.workKind', 'projects_issues', 'work_kind', workKindSchema, NULL),
  check('IssueAcceptanceCriterion.status', 'projects_acceptance_criteria', 'status', criterionStatusSchema),
  check('IssueDependency.type', 'projects_issue_dependencies', 'type', issueDependencyTypeSchema),
  check('IssueEvent.actorType', 'projects_issue_events', 'actor_type', issueEventActorTypeSchema),
  check('IssueEvent.type', 'projects_issue_events', 'type', issueEventTypeSchema),
  check('IssueRelation.type', 'projects_issue_relations', 'type', issueRelationTypeSchema),
  check('LocalWorkRecord.kind', 'projects_local_work_records', 'kind', localWorkKindSchema),
  check('Machine.role', 'projects_machines', 'role', machineRoleSchema),
  check('MachineCommand.kind', 'projects_machine_commands', 'kind', machineCommandKindSchema),
  check('Plan.kind', 'projects_plans', 'kind', planDbKindSchema),
  check('Plan.status', 'projects_plans', 'status', planStatusSchema, NULL),
  check('PlanAssociation.scopeTargetType', 'projects_plan_associations', 'scope_target_type', planSupersedeTargetTypeSchema, NULL),
  check('PlanAssociation.targetType', 'projects_plan_associations', 'target_type', planAssociationTargetTypeSchema),
  check('PlanDocument.kind', 'projects_plan_documents', 'kind', PLAN_DOCUMENT_KINDS),
  check('PlanFeedback.kind', 'projects_plan_feedback', 'kind', planFeedbackKindSchema),
  check('PlanPhase.status', 'projects_plan_phases', 'status', planPhaseStatusSchema),
  check('PlanRevision.draftedByKind', 'projects_plan_revisions', 'drafted_by_kind', planRevisionActorKindSchema),
  check('PlanRevision.status', 'projects_plan_revisions', 'status', planStatusSchema, NULL),
  check('PreferenceAudit.scopeType', 'preference_audits', 'scope_type', preferenceScopeTypeSchema),
  check('ProjectCustomField.fieldType', 'projects_project_custom_fields', 'field_type', customFieldTypeSchema),
  check('ProjectDevelopmentPolicy.childResultVisibility', 'projects_project_development_policies', 'child_result_visibility', childResultVisibilitySchema),
  check('ProjectEventLink.kind', 'projects_event_links', 'kind', projectEventLinkKindSchema),
  check('ProjectSource.kind', 'projects_project_sources', 'kind', projectSourceKindSchema),
  check('ProjectTemplate.kind', 'projects_project_templates', 'kind', projectTemplateKindSchema),
  check('Reaction.subjectType', 'projects_reactions', 'subject_type', reactionSubjectTypeSchema),
  check('ReconciliationObligation.status', 'reconciliation_obligations', 'status', reconciliationObligationStatusSchema),
  check('Release.status', 'projects_releases', 'status', releaseStatusSchema),
  check('RepositoryChangedPath.status', 'projects_repository_changed_paths', 'status', repositoryChangedPathStatusSchema),
  check('ResourcePin.kind', 'projects_resource_pins', 'kind', RESOURCE_PIN_KINDS),
  check('ResourcePin.subjectType', 'projects_resource_pins', 'subject_type', coordinationSubjectTypeSchema),
  check('ResourcePin.targetType', 'projects_resource_pins', 'target_type', resourcePinInternalTargetTypeSchema, NULL),
  check('ReviewFinding.category', 'projects_review_findings', 'category', findingCategorySchema),
  check('Run.docsStatus', 'projects_runs', 'docs_status', runDocsStatusSchema, NULL),
  check('Run.status', 'projects_runs', 'status', runStatusSchema),
  check('RunDependency.fromType', 'projects_run_dependencies', 'from_type', dependencyNodeTypeSchema),
  check('RunDependency.toType', 'projects_run_dependencies', 'to_type', dependencyNodeTypeSchema),
  check('RunStep.kind', 'projects_run_steps', 'kind', stepKindSchema, NULL),
  check('RunStep.status', 'projects_run_steps', 'status', stepStatusSchema),
  check('RunTask.status', 'projects_run_tasks', 'status', taskStatusSchema),
  check('RunTaskAttempt.status', 'projects_run_task_attempts', 'status', runTaskAttemptStatusSchema),
  check('RuntimeEvent.kind', 'projects_runtime_events', 'kind', runtimeEventKindSchema),
  check('SavedView.scopeType', 'projects_saved_views', 'scope_type', savedViewScopeTypeSchema),
  check('SavedView.subjectType', 'projects_saved_views', 'subject_type', savedViewSubjectTypeSchema),
  check('SavedView.visibility', 'projects_saved_views', 'visibility', savedViewVisibilitySchema),
  check('SoftwareBinding.kind', 'projects_software_bindings', 'kind', softwareBindingKindSchema),
  check('SoftwareEntity.confidence', 'projects_software_entities', 'confidence', softwareConfidenceSchema),
  check('SoftwareEntity.kind', 'projects_software_entities', 'kind', softwareEntityKindSchema),
  check('SoftwareEntity.reviewState', 'projects_software_entities', 'review_state', softwareReviewStateSchema),
  check('SoftwareEntity.verificationState', 'projects_software_entities', 'verification_state', softwareVerificationStateSchema),
  check('SoftwareEntityLink.docsStatus', 'projects_software_entity_links', 'docs_status', softwareEntityLinkDocsStatusSchema, NULL),
  check('SoftwareEntityLink.subjectType', 'projects_software_entity_links', 'subject_type', softwareLinkSubjectSchema),
  check('StatusUpdate.subjectType', 'projects_status_updates', 'subject_type', coordinationSubjectTypeSchema),
  check('TeamAuditEvent.type', 'projects_team_audit_events', 'type', teamAuditEventTypeSchema),
  check('Verification.kind', 'projects_verifications', 'kind', verificationKindSchema),
  check('Verification.status', 'projects_verifications', 'status', checkStatusSchema),
  check('Verification.subjectType', 'projects_verifications', 'subject_type', verificationSubjectTypeSchema),
  check('WebhookDelivery.status', 'projects_webhook_deliveries', 'status', webhookDeliveryStatusSchema),
  check('WorkItemDevelopmentLink.kind', 'work_item_development_links', 'kind', workItemDevelopmentLinkKindSchema),
  check('WorkItemDevelopmentLink.state', 'work_item_development_links', 'state', workItemDevelopmentLinkStateSchema, NULL),
]

/** Constraint name for an entry: `<table>_<column>_check`, as Prisma names CHECKs. */
export function stateCheckName(entry: Pick<StateCheck, 'table' | 'column'>): string {
  return `${entry.table}_${entry.column}_check`
}

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/** The CHECK expression for an entry, as written into migrations. */
export function stateCheckExpression(entry: StateCheck): string {
  const list = entry.values.map(literal).join(', ')
  const column = `"${entry.column}"`
  return entry.nullable
    ? `${column} IS NULL OR ${column} IN (${list})`
    : `${column} IN (${list})`
}

/**
 * Migration SQL for entries: drop any earlier constraint of the same name, add
 * it NOT VALID (no table scan under lock), then validate existing rows.
 */
export function stateCheckSql(entries: readonly StateCheck[]): string {
  return entries
    .map((entry) => {
      const name = `"${stateCheckName(entry)}"`
      const table = `"${entry.table}"`
      return [
        `ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${name};`,
        `ALTER TABLE ${table} ADD CONSTRAINT ${name}`,
        `  CHECK (${stateCheckExpression(entry)}) NOT VALID;`,
        `ALTER TABLE ${table} VALIDATE CONSTRAINT ${name};`,
      ].join('\n')
    })
    .join('\n\n')
}
