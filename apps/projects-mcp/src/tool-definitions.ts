import { registerGitHubTools } from './github-tools'
import { registerPlanningTools } from './planning-tools'
import { registerPhaseWriteTools } from './phase-tools'
import { registerDevelopmentWorkTools } from './development-work-tools'
import { registerLiveDeliveryTools } from './live-delivery-tools'
import { registerSoftwareTools } from './software-tools'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { McpServer } from '@modelcontextprotocol/server'

import type { Config } from './config'
import { withToolErrorBoundary } from './format'
import {
  handleAcceptanceCriteriaCreate,
  handleAcceptanceCriteriaDelete,
  handleAcceptanceCriteriaGet,
  handleAcceptanceCriteriaList,
  handleAcceptanceCriteriaUpdate,
  handleActivityList,
  handleDevelopmentContextCompact,
  handleDevelopmentPolicyGet,
  handleDevelopmentPolicyAdoptV2,
  handleDevelopmentPolicyUpdate,
  handleDevelopmentSessionStart,
  handleAgentExecutionContext,
  handleAgentExecutionCreate,
  handleAgentExecutionDelegate,
  handleDelegationTokenCreate,
  handleDelegationTokenRevoke,
  handleAgentExecutionReport,
  handleAgentExecutionReportGet,
  handleAgentExecutionReportSubmit,
  handleAgentExecutionReportsList,
  handleAgentExecutionUpdate,
  handleAiCatalogAttributionResolve,
  handleAiCatalogHarnessGet,
  handleAiCatalogHarnessesList,
  handleAiCatalogModelGet,
  handleAiCatalogModelsList,
  handleAiCatalogRuntimeOptionsGet,
  handleHarnessSessionsComplete,
  handleHarnessSessionsCreateOrResume,
  handleHarnessSessionsGet,
  handleCustomModulesList,
  handleCustomRecordGet,
  handleCustomRecordsList,
  handleCycleGet,
  handleCyclesList,
  handleIssueComment,
  handleIssueComments,
  handleIssueCreate,
  handleIssueEvents,
  handleIssueGet,
  handleIssueBrief,
  handleIssueDependenciesList,
  handleIssueDependencyCreate,
  handleIssueDevelopmentLink,
  handleIssueDevelopmentLinks,
  handleIssuesList,
  handleIssueUpdate,
  handleImplementationBriefContext,
  handleImplementationBriefsCreate,
  handleImplementationBriefsDelete,
  handleImplementationBriefsGet,
  handleImplementationBriefsList,
  handleImplementationBriefsUpdate,
  handleImplementationContext,
  handleImplementationDecisionsCreate,
  handleImplementationDecisionsGet,
  handleImplementationDecisionsList,
  handleImplementationDecisionsUpdate,
  handleImplementationHandoff,
  handleImplementationRunsComplete,
  handleImplementationRunsCreate,
  handleImplementationRunsGet,
  handleImplementationRunsList,
  handleImplementationRunsUpdate,
  handleImplementationPlansGet,
  handleImplementationPlansHistory,
  handleImplementationPlansUpsert,
  handleImplementationTasksCreate,
  handleImplementationTasksList,
  handleImplementationTasksSync,
  handleImplementationStepsCreate,
  handleImplementationStepsDelete,
  handleImplementationStepsGet,
  handleImplementationStepsList,
  handleImplementationStepsUpdate,
  handleLabelCreate,
  handleCaptureCreate,
  handleCapturesList,
  handleCapturePromote,
  handleLabelsList,
  handleMilestonesList,
  handlePhaseGet,
  handlePhasesList,
  handleProjectCreate,
  handleProjectGet,
  handleProjectsList,
  handleProjectUpdate,
  handleRepositoriesCreate,
  handleRepositoriesGet,
  handleRepositoriesList,
  handleRepositoriesUpdate,
  handleReportBudgetVariance,
  handleReportHealth,
  handleReportTime,
  handleReportWork,
  handleReportWorkload,
  handleTaskListsList,
  handleTemplateGet,
  handleTemplatesList,
  handleTimeEntriesList,
  handleTimeEntryCreate,
  handleTimeSummary,
  handleVerificationCheckCreate,
  handleVerificationCheckUpdate,
  handleWikiPageGet,
  handleWikiPageCreate,
  handleWikiPagesList,
  handleWikiPageUpdate,
  handleWorkflowStatesList,
  handleWorkItemTypesList,
  handleWorkspaceGet,
} from './handlers'
import {
  acceptanceCriteriaCreateSchema,
  acceptanceCriteriaDeleteSchema,
  acceptanceCriteriaGetSchema,
  acceptanceCriteriaListOutputSchema,
  acceptanceCriteriaListSchema,
  acceptanceCriteriaUpdateSchema,
  acceptanceCriterionDeletedOutputSchema,
  acceptanceCriterionOutputSchema,
  activityListOutputSchema,
  activityListSchema,
  agentExecutionContextOutputSchema,
  agentExecutionContextSchema,
  agentExecutionCreateSchema,
  agentExecutionDelegateSchema,
  agentExecutionOutputSchema,
  delegationTokenCreateOutputSchema,
  delegationTokenCreateSchema,
  delegationTokenRevokeOutputSchema,
  delegationTokenRevokeSchema,
  agentExecutionReportGetSchema,
  agentExecutionReportOutputSchema,
  agentExecutionReportSchema,
  agentExecutionReportSubmitSchema,
  agentExecutionReportsListOutputSchema,
  agentExecutionReportsListSchema,
  agentExecutionUpdateSchema,
  aiCatalogAttributionOutputSchema,
  aiCatalogAttributionResolveSchema,
  aiCatalogEntriesOutputSchema,
  aiCatalogEntryOutputSchema,
  aiCatalogHarnessGetSchema,
  aiCatalogHarnessesListSchema,
  aiCatalogModelGetSchema,
  aiCatalogModelsListSchema,
  aiCatalogRuntimeOptionsGetSchema,
  aiCatalogRuntimeOptionsOutputSchema,
  customModulesListOutputSchema,
  customModulesListSchema,
  customRecordGetOutputSchema,
  customRecordGetSchema,
  customRecordsListOutputSchema,
  customRecordsListSchema,
  cycleGetOutputSchema,
  cycleGetSchema,
  cyclesListOutputSchema,
  cyclesListSchema,
  issueCommentOutputSchema,
  issueCommentSchema,
  issueCommentsOutputSchema,
  issueCommentsSchema,
  issueCreateOutputSchema,
  issueCreateSchema,
  issueEventsOutputSchema,
  issueEventsSchema,
  issueGetOutputSchema,
  issueGetSchema,
  issueBriefOutputSchema,
  issueBriefSchema,
  issueDependenciesListOutputSchema,
  issueDependenciesListSchema,
  issueDependencyCreateOutputSchema,
  issueDependencyCreateSchema,
  issueDevelopmentLinkOutputSchema,
  issueDevelopmentLinkSchema,
  issueDevelopmentLinksOutputSchema,
  issueDevelopmentLinksSchema,
  issuesListOutputSchema,
  issuesListSchema,
  issueUpdateOutputSchema,
  issueUpdateSchema,
  implementationBriefContextOutputSchema,
  implementationBriefContextSchema,
  implementationBriefDeletedOutputSchema,
  implementationBriefOutputSchema,
  implementationBriefsCreateSchema,
  implementationBriefsDeleteSchema,
  implementationBriefsGetSchema,
  implementationBriefsListOutputSchema,
  implementationBriefsListSchema,
  implementationBriefsUpdateSchema,
  implementationContextOutputSchema,
  implementationContextSchema,
  developmentContextCompactOutputSchema,
  developmentContextCompactSchema,
  developmentPolicyGetSchema,
  developmentPolicyAdoptV2Schema,
  developmentPolicyOutputSchema,
  developmentPolicyUpdateSchema,
  developmentSessionStartOutputSchema,
  developmentSessionStartSchema,
  implementationTasksSyncOutputSchema,
  implementationTasksSyncSchema,
  implementationTasksCreateSchema,
  implementationTasksListSchema,
  implementationTasksListOutputSchema,
  implementationTaskOutputSchema,
  implementationDecisionsCreateSchema,
  implementationDecisionsGetSchema,
  implementationDecisionsListOutputSchema,
  implementationDecisionsListSchema,
  implementationDecisionsUpdateSchema,
  implementationDecisionOutputSchema,
  implementationHandoffOutputSchema,
  implementationHandoffSchema,
  implementationRunsCompleteSchema,
  implementationRunsCreateSchema,
  implementationRunsGetSchema,
  implementationRunsListOutputSchema,
  implementationRunsListSchema,
  implementationRunsUpdateSchema,
  implementationRunOutputSchema,
  implementationPlanOutputSchema,
  implementationPlansGetSchema,
  implementationPlansHistoryOutputSchema,
  implementationPlansHistorySchema,
  implementationPlansUpsertSchema,
  implementationStepsCreateSchema,
  implementationStepsDeleteSchema,
  implementationStepsGetSchema,
  implementationStepsListOutputSchema,
  implementationStepsListSchema,
  implementationStepsUpdateSchema,
  implementationStepDeletedOutputSchema,
  implementationStepOutputSchema,
  labelCreateOutputSchema,
  labelCreateSchema,
  captureCreateOutputSchema,
  captureCreateSchema,
  capturesListOutputSchema,
  capturesListSchema,
  capturePromoteOutputSchema,
  capturePromoteSchema,
  labelsListOutputSchema,
  labelsListSchema,
  milestonesListOutputSchema,
  milestonesListSchema,
  phaseGetOutputSchema,
  phaseGetSchema,
  phasesListOutputSchema,
  phasesListSchema,
  projectCreateOutputSchema,
  projectCreateSchema,
  projectGetOutputSchema,
  projectGetSchema,
  projectsListOutputSchema,
  projectsListSchema,
  projectUpdateOutputSchema,
  projectUpdateSchema,
  repositoriesCreateSchema,
  repositoriesGetSchema,
  repositoriesListOutputSchema,
  repositoriesListSchema,
  repositoriesUpdateSchema,
  repositoryOutputSchema,
  harnessSessionsCreateSchema,
  harnessSessionsGetSchema,
  harnessSessionsCompleteSchema,
  harnessSessionOutputSchema,
  reportBudgetVarianceOutputSchema,
  reportBudgetVarianceSchema,
  reportHealthOutputSchema,
  reportHealthSchema,
  reportTimeOutputSchema,
  reportTimeSchema,
  reportWorkloadOutputSchema,
  reportWorkloadSchema,
  reportWorkOutputSchema,
  reportWorkSchema,
  taskListsListOutputSchema,
  taskListsListSchema,
  templateGetOutputSchema,
  templateGetSchema,
  templatesListOutputSchema,
  templatesListSchema,
  timeEntriesListOutputSchema,
  timeEntriesListSchema,
  timeEntryCreateOutputSchema,
  timeEntryCreateSchema,
  timeSummaryOutputSchema,
  timeSummaryQuerySchema,
  verificationCheckCreateSchema,
  verificationCheckOutputSchema,
  verificationCheckUpdateSchema,
  wikiPageGetOutputSchema,
  wikiPageGetSchema,
  wikiPageCreateSchema,
  wikiPagesListSchema,
  wikiPagesListOutputSchema,
  wikiPageUpdateSchema,
  workflowStatesListOutputSchema,
  workflowStatesListSchema,
  workItemTypesListOutputSchema,
  workItemTypesListSchema,
  workspaceGetOutputSchema,
  workspaceGetSchema,
} from './schemas'

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

const CREATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

const UPDATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const

/**
 * Registers all 876 Projects tools onto the provided v2 McpServer instance.
 */
export function registerProjectTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
): void {
  registerGitHubTools(server, client, config)
  registerPlanningTools(server, client, config)
  registerPhaseWriteTools(server, client, config)
  registerDevelopmentWorkTools(server, client, config)
  registerLiveDeliveryTools(server, client, config)
  registerSoftwareTools(server, client, config)

  // 1. workspace_get
  server.registerTool(
    'workspace_get',
    {
      description:
        'Retrieve the 876 Projects workspace orientation details for the configured organization. Returns the tenant record and all projects with their key, status, health, lead user, target date, and open-issue count. Open issues are calculated from the organization’s configured workflow-state categories rather than fixed status names. Call this first to discover available project keys.',
      inputSchema: workspaceGetSchema,
      outputSchema: workspaceGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleWorkspaceGet(client, config, args))
  )

  // 2. projects_list
  server.registerTool(
    'projects_list',
    {
      description:
        'List projects in the 876 Projects workspace. Filter by status (planned, active, paused, completed, canceled), lead user ID, free-text search query, or include archived projects. Returns a summary of matching projects.',
      inputSchema: projectsListSchema,
      outputSchema: projectsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleProjectsList(client, config, args))
  )

  // 3. project_get
  server.registerTool(
    'project_get',
    {
      description:
        'Retrieve a single project in the 876 Projects workspace by its unique ID or key (e.g. CONSOLE). Returns full project metadata including status, health, lead user, dates, member count, and the optional project-level default work item type.',
      inputSchema: projectGetSchema,
      outputSchema: projectGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleProjectGet(client, config, args))
  )

  // 4. project_create
  server.registerTool(
    'project_create',
    {
      description:
        'Create a new project in the 876 Projects workspace. A project can optionally select one of the organization’s configured work item types as its default for new issues.',
      inputSchema: projectCreateSchema,
      outputSchema: projectCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleProjectCreate(client, config, args))
  )

  // 5. project_update
  server.registerTool(
    'project_update',
    {
      description:
        'Update an existing project in the 876 Projects workspace by ID or key, including its optional project-level default work item type.',
      inputSchema: projectUpdateSchema,
      outputSchema: projectUpdateOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleProjectUpdate(client, config, args))
  )

  // 6. issues_list
  server.registerTool(
    'issues_list',
    {
      description:
        'List issues in the 876 Projects workspace. Comments often carry the requester’s specification, so retrieve an issue before implementing. Filter by project, configured workflow-state key, priority, assignee, label, or free text. Use workflow_states_list to discover valid status keys.',
      inputSchema: issuesListSchema,
      outputSchema: issuesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssuesList(client, config, args))
  )

  // 7. issue_get
  server.registerTool(
    'issue_get',
    {
      description:
        'Retrieve a single issue by ID or identifier. Comments are included by default. Returns the configured workflow state, work item type, milestone, custom-field values, labels, timestamps, and activity counts.',
      inputSchema: issueGetSchema,
      outputSchema: issueGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueGet(client, config, args))
  )

  server.registerTool(
    'issue_dependencies_list',
    {
      description:
        'List normalized predecessor and successor dependency edges for an issue. Use this as the canonical dependency graph; descriptions may explain strategy but are not dependency data.',
      inputSchema: issueDependenciesListSchema,
      outputSchema: issueDependenciesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleIssueDependenciesList(client, config, args)
    )
  )

  server.registerTool(
    'issue_dependency_create',
    {
      description:
        'Create a normalized dependency between two existing issues. Resolve actual issue IDs or identifiers first; never encode dependency order only in Markdown. Requires projects:write scope.',
      inputSchema: issueDependencyCreateSchema,
      outputSchema: issueDependencyCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleIssueDependencyCreate(client, config, args)
    )
  )

  // 8. issue_brief
  server.registerTool(
    'issue_brief',
    {
      description:
        'Retrieve one issue as a complete, paste-ready markdown brief for an implementing agent: metadata, description, parent, sub-issues, links, attachments and every comment in chronological order. Prefer this over issue_get when you are about to implement the issue, because comments frequently carry the specification that supersedes the description.',
      inputSchema: issueBriefSchema,
      outputSchema: issueBriefOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueBrief(client, config, args))
  )

  server.registerTool(
    'issue_development_link',
    {
      description:
        'Record what was built for an issue: a branch, pull request, commit or deployment. Idempotent on the external id, so re-recording the same pull request updates it instead of duplicating it. Use this at the end of an implementation run so the issue itself shows the work, for someone reading it away from the codebase.',
      inputSchema: issueDevelopmentLinkSchema,
      outputSchema: issueDevelopmentLinkOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleIssueDevelopmentLink(client, config, args)
    )
  )
  server.registerTool(
    'issue_development_links',
    {
      description: 'List development links recorded for an issue.',
      inputSchema: issueDevelopmentLinksSchema,
      outputSchema: issueDevelopmentLinksOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleIssueDevelopmentLinks(client, config, args)
    )
  )

  // 9. issue_create
  server.registerTool(
    'issue_create',
    {
      description:
        'Create a schedulable Projects work item using the organization’s configured WorkItemTypes. When work has already been classified, set typeKey explicitly to the configured Bug, Task, Feature, Epic, or Subtask role. Omit it only when intentionally accepting the Project default. Optionally set workKind for Task/Subtask engineering intent; type is structural, work kind is intent, labels are context. Use work_item_types_list and workflow_states_list to resolve configured values.',
      inputSchema: issueCreateSchema,
      outputSchema: issueCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueCreate(client, config, args))
  )

  // 9. issue_update
  server.registerTool(
    'issue_update',
    {
      description:
        'Update an existing issue using configured workflow-state and work-item-type keys. Type changes also prune custom-field values that no longer apply.',
      inputSchema: issueUpdateSchema,
      outputSchema: issueUpdateOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueUpdate(client, config, args))
  )

  // 10. issue_comment
  server.registerTool(
    'issue_comment',
    {
      description:
        'Add a new comment to an issue. The MCP server must be configured with a default user ID so comment ownership can be recorded and later enforced.',
      inputSchema: issueCommentSchema,
      outputSchema: issueCommentOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueComment(client, config, args))
  )

  // 11. issue_comments
  server.registerTool(
    'issue_comments',
    {
      description:
        'Read an issue comment thread oldest first. Comments carry the requester’s specification and must be read before implementing.',
      inputSchema: issueCommentsSchema,
      outputSchema: issueCommentsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueComments(client, config, args))
  )

  // 12. issue_events
  server.registerTool(
    'issue_events',
    {
      description:
        'Retrieve the audit history and activity events for an issue by ID or identifier.',
      inputSchema: issueEventsSchema,
      outputSchema: issueEventsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleIssueEvents(client, config, args))
  )

  // 13. labels_list
  server.registerTool(
    'labels_list',
    {
      description:
        'List all issue labels configured in the 876 Projects workspace for this organization.',
      inputSchema: labelsListSchema,
      outputSchema: labelsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleLabelsList(client, config, args))
  )

  // 14. label_create
  server.registerTool(
    'label_create',
    {
      description:
        'Create a new issue label in the 876 Projects workspace. Requires a unique label name, with optional hex color code and description.',
      inputSchema: labelCreateSchema,
      outputSchema: labelCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleLabelCreate(client, config, args))
  )

  server.registerTool(
    'capture_create',
    {
      description:
        'Capture a raw idea without choosing a project, type or status. Use this when the user is thinking out loud and the thought is not yet a work item; it lands in the inbox for triage later. Prefer this over issue_create when no project has been named.',
      inputSchema: captureCreateSchema,
      outputSchema: captureCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCaptureCreate(client, config, args))
  )
  server.registerTool(
    'captures_list',
    {
      description:
        'List raw ideas in the triage inbox, optionally filtering by lifecycle status.',
      inputSchema: capturesListSchema,
      outputSchema: capturesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCapturesList(client, config, args))
  )
  server.registerTool(
    'capture_promote',
    {
      description: 'Promote a capture into an issue in the selected project.',
      inputSchema: capturePromoteSchema,
      outputSchema: capturePromoteOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCapturePromote(client, config, args))
  )

  // 15. work_item_types_list
  server.registerTool(
    'work_item_types_list',
    {
      description:
        'List active work item types configured for the organization. Use returned IDs for project defaults and returned keys for issue typeKey.',
      inputSchema: workItemTypesListSchema,
      outputSchema: workItemTypesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleWorkItemTypesList(client, config, args)
    )
  )

  // 16. workflow_states_list
  server.registerTool(
    'workflow_states_list',
    {
      description:
        'List active workflow states configured for the organization. Use returned keys for issue status filters and mutations; do not assume preset status names.',
      inputSchema: workflowStatesListSchema,
      outputSchema: workflowStatesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleWorkflowStatesList(client, config, args)
    )
  )

  // 17. milestones_list
  server.registerTool(
    'milestones_list',
    {
      description:
        'List Project Phases (durable Milestones) for one project. Use returned IDs when assigning an Issue to its outcome-oriented Project Phase.',
      inputSchema: milestonesListSchema,
      outputSchema: milestonesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleMilestonesList(client, config, args))
  )

  // 18. phases_list
  server.registerTool(
    'phases_list',
    {
      description:
        'List Project Phases (durable Milestones) with optional project and status filters. Omit projectId to list across the organization. Project Phases group Issues by delivery outcome; Cycles group work by time.',
      inputSchema: phasesListSchema,
      outputSchema: phasesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handlePhasesList(client, config, args))
  )

  // 19. phase_get
  server.registerTool(
    'phase_get',
    {
      description:
        'Retrieve one Project Phase (durable Milestone) by ID. A Project Phase groups Issues by delivery outcome.',
      inputSchema: phaseGetSchema,
      outputSchema: phaseGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handlePhaseGet(client, config, args))
  )

  // 20. cycles_list
  server.registerTool(
    'cycles_list',
    {
      description:
        'List cycles with optional project and status filters. Omit filters to list across the organization.',
      inputSchema: cyclesListSchema,
      outputSchema: cyclesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCyclesList(client, config, args))
  )

  // 21. cycle_get
  server.registerTool(
    'cycle_get',
    {
      description: 'Retrieve one cycle by ID with progress and throughput.',
      inputSchema: cycleGetSchema,
      outputSchema: cycleGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCycleGet(client, config, args))
  )

  // 22. task_lists_list
  server.registerTool(
    'task_lists_list',
    {
      description:
        'List task lists for one project with progress and ownership.',
      inputSchema: taskListsListSchema,
      outputSchema: taskListsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTaskListsList(client, config, args))
  )

  // 23. time_entries_list
  server.registerTool(
    'time_entries_list',
    {
      description:
        'List time entries filtered by user, project, issue, window, billable flag, or approval status.',
      inputSchema: timeEntriesListSchema,
      outputSchema: timeEntriesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTimeEntriesList(client, config, args))
  )

  // 24. time_summary
  server.registerTool(
    'time_summary',
    {
      description:
        'Summarize logged time totals grouped by project, user, issue, or day for a window.',
      inputSchema: timeSummaryQuerySchema,
      outputSchema: timeSummaryOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTimeSummary(client, config, args))
  )

  // 25. report_work
  server.registerTool(
    'report_work',
    {
      description:
        'Read the work report for a window with counts by state, type, assignee, overdue, and total.',
      inputSchema: reportWorkSchema,
      outputSchema: reportWorkOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReportWork(client, config, args))
  )

  // 26. report_health
  server.registerTool(
    'report_health',
    {
      description:
        'Read the project health report with progress, open items, overdue, and budget consumption per project.',
      inputSchema: reportHealthSchema,
      outputSchema: reportHealthOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReportHealth(client, config, args))
  )

  // 27. report_time
  server.registerTool(
    'report_time',
    {
      description:
        'Read the time report for a window grouped by project, user, or issue with billable splits.',
      inputSchema: reportTimeSchema,
      outputSchema: reportTimeOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReportTime(client, config, args))
  )

  // 28. report_budget_variance
  server.registerTool(
    'report_budget_variance',
    {
      description:
        'Read the budget variance report for a window with budgeted versus actual minutes per project.',
      inputSchema: reportBudgetVarianceSchema,
      outputSchema: reportBudgetVarianceOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleReportBudgetVariance(client, config, args)
    )
  )

  // 29. report_workload
  server.registerTool(
    'report_workload',
    {
      description:
        'Read the workload report for a window with assigned, planned, logged, and capacity minutes per member.',
      inputSchema: reportWorkloadSchema,
      outputSchema: reportWorkloadOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReportWorkload(client, config, args))
  )

  // 30. templates_list
  server.registerTool(
    'templates_list',
    {
      description: 'List project templates available for new projects.',
      inputSchema: templatesListSchema,
      outputSchema: templatesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTemplatesList(client, config, args))
  )

  // 31. template_get
  server.registerTool(
    'template_get',
    {
      description:
        'Retrieve one project template by ID with version and counts.',
      inputSchema: templateGetSchema,
      outputSchema: templateGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTemplateGet(client, config, args))
  )

  // 32. custom_modules_list
  server.registerTool(
    'custom_modules_list',
    {
      description: 'List custom modules configured in the workspace.',
      inputSchema: customModulesListSchema,
      outputSchema: customModulesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleCustomModulesList(client, config, args)
    )
  )

  // 33. custom_records_list
  server.registerTool(
    'custom_records_list',
    {
      description:
        'List records in one custom module with optional status, project, search, and field filters.',
      inputSchema: customRecordsListSchema,
      outputSchema: customRecordsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleCustomRecordsList(client, config, args)
    )
  )

  // 34. custom_record_get
  server.registerTool(
    'custom_record_get',
    {
      description: 'Retrieve one custom module record by module and record ID.',
      inputSchema: customRecordGetSchema,
      outputSchema: customRecordGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleCustomRecordGet(client, config, args))
  )

  // 35. activity_list
  server.registerTool(
    'activity_list',
    {
      description:
        'List recent project activity oldest or newest first with cursor pagination.',
      inputSchema: activityListSchema,
      outputSchema: activityListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleActivityList(client, config, args))
  )

  server.registerTool(
    'wiki_page_create',
    {
      description:
        'Create canonical project documentation (specification, architecture, decision record, runbook). Link issueId and implementationRunId when relevant. Use implementation_plan_upsert for the canonical implementation plan. Supply authorExecutionId for agent authorship; the API verifies tenant, project and run. Human authorship comes from authenticated web context and cannot be supplied through MCP.',
      inputSchema: wikiPageCreateSchema,
      outputSchema: wikiPageGetOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleWikiPageCreate(client, config, args))
  )
  server.registerTool(
    'wiki_pages_list',
    {
      description:
        'Discover existing canonical project documentation before creating another page. Returns bounded metadata without document bodies; filter by Issue/Run and paginate by page ID. Read a selected page with wiki_page_get.',
      inputSchema: wikiPagesListSchema,
      outputSchema: wikiPagesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleWikiPagesList(client, config, args))
  )
  server.registerTool(
    'wiki_page_update',
    {
      description:
        'Write a new Wiki revision with validated agent-execution authorship when supplied. Human authorship comes from authenticated web context and cannot be supplied through MCP. Historical revisions remain unchanged.',
      inputSchema: wikiPageUpdateSchema,
      outputSchema: wikiPageGetOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleWikiPageUpdate(client, config, args))
  )

  // 36. wiki_page_get
  server.registerTool(
    'wiki_page_get',
    {
      description: 'Retrieve one wiki page by project and slug or ID.',
      inputSchema: wikiPageGetSchema,
      outputSchema: wikiPageGetOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleWikiPageGet(client, config, args))
  )

  // 37. time_entry_create
  server.registerTool(
    'time_entry_create',
    {
      description:
        'Log a time entry for a project with start, end, and optional issue, milestone, or note. Requires the projects:write scope.',
      inputSchema: timeEntryCreateSchema,
      outputSchema: timeEntryCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleTimeEntryCreate(client, config, args))
  )

  // 38. repositories_list
  server.registerTool(
    'repositories_list',
    {
      description:
        'List implementation repositories available for delivery runs.',
      inputSchema: repositoriesListSchema,
      outputSchema: repositoriesListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleRepositoriesList(client, config, args)
    )
  )

  // 39. repositories_create
  server.registerTool(
    'repositories_create',
    {
      description:
        'Register a repository for delivery runs. Requires the projects:write scope.',
      inputSchema: repositoriesCreateSchema,
      outputSchema: repositoryOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleRepositoriesCreate(client, config, args)
    )
  )

  // 40. repositories_get
  server.registerTool(
    'repositories_get',
    {
      description:
        'Retrieve one implementation repository with its provider details.',
      inputSchema: repositoriesGetSchema,
      outputSchema: repositoryOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleRepositoriesGet(client, config, args))
  )

  // 41. repositories_update
  server.registerTool(
    'repositories_update',
    {
      description:
        'Update an implementation repository. Requires the projects:write scope.',
      inputSchema: repositoriesUpdateSchema,
      outputSchema: repositoryOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleRepositoriesUpdate(client, config, args)
    )
  )

  // 42. harness_sessions_create_or_resume
  server.registerTool(
    'harness_sessions_create_or_resume',
    {
      description:
        'Start or resume a harness session for the active coding session. Repeating a create with the same sourceRef returns the existing session instead of duplicating it. Pass the harness-native session ID as externalSessionId when the harness exposes one; leave it null otherwise. Never ask the user for identity Projects metadata can determine. Requires the projects:write scope.',
      inputSchema: harnessSessionsCreateSchema,
      outputSchema: harnessSessionOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleHarnessSessionsCreateOrResume(client, config, args)
    )
  )

  server.registerTool(
    'development_session_start',
    {
      description:
        'Start or resume a development session. Resolves projectId from the Project ID/key or workIntent.projectId; returns canonical projectId and trackingWarnings. Missing Project binding is an explicit presence degradation. Registration is not live: use a root/worker harness adapter and verify delivery_live_scopes_list after execution registration. Pass workIntent and trackingWarnings from development_work_prepare and trusted harness-native identity. Never copy prompts or private reasoning. Requires projects:write.',
      inputSchema: developmentSessionStartSchema,
      outputSchema: developmentSessionStartOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDevelopmentSessionStart(client, config, args)
    )
  )

  // 42a. harness_sessions_get
  server.registerTool(
    'harness_sessions_get',
    {
      description:
        'Retrieve one harness session with its harness, session, and lifecycle state.',
      inputSchema: harnessSessionsGetSchema,
      outputSchema: harnessSessionOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleHarnessSessionsGet(client, config, args)
    )
  )

  // 42b. harness_sessions_complete
  server.registerTool(
    'harness_sessions_complete',
    {
      description:
        'Complete a harness session. Idempotent: completing an already-completed session returns it unchanged. Requires the projects:write scope.',
      inputSchema: harnessSessionsCompleteSchema,
      outputSchema: harnessSessionOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleHarnessSessionsComplete(client, config, args)
    )
  )

  // 42. implementation_runs_list
  server.registerTool(
    'implementation_runs_list',
    {
      description:
        'List implementation runs for an issue, ordered by run number.',
      inputSchema: implementationRunsListSchema,
      outputSchema: implementationRunsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationRunsList(client, config, args)
    )
  )

  // 43. implementation_runs_create
  server.registerTool(
    'implementation_runs_create',
    {
      description:
        'Start an implementation run for an issue. executionPattern is required: use direct for one implementer, orchestrated for delegated workers, parallel for peer workers, continued for a real continuation, or mixed when topology combines/changes. Runs auto-number per issue; repeating a create with the same sourceRef returns the existing run. Requires the projects:write scope.',
      inputSchema: implementationRunsCreateSchema,
      outputSchema: implementationRunOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationRunsCreate(client, config, args)
    )
  )

  // 44. implementation_runs_get
  server.registerTool(
    'implementation_runs_get',
    {
      description:
        'Retrieve one implementation run with its current status and targets.',
      inputSchema: implementationRunsGetSchema,
      outputSchema: implementationRunOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationRunsGet(client, config, args)
    )
  )

  // 45. implementation_runs_update
  server.registerTool(
    'implementation_runs_update',
    {
      description:
        'Update an implementation run. Adopt a new plan revision by supplying planPageId, planRevisionId, and the current expectedCurrentRevisionId; the server appends adoption history atomically. Completed and canceled runs are immutable; finish a run with implementation_runs_complete instead. Requires the projects:write scope.',
      inputSchema: implementationRunsUpdateSchema,
      outputSchema: implementationRunOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationRunsUpdate(client, config, args)
    )
  )

  // 46. implementation_runs_complete
  server.registerTool(
    'implementation_runs_complete',
    {
      description:
        'Complete an implementation run on implementation lifecycle truth. Provide a truthful outcome and completionSummary, required for tracking-v2 Runs. Active executions, invalid transitions, and invalid completion declarations reject this write; missing plans, reports, verification, documentation, or reconciliation never block termination. Returns the Run. Read development_context after completion to inspect trackingHealth. Requires the projects:write scope.',
      inputSchema: implementationRunsCompleteSchema,
      outputSchema: implementationRunOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationRunsComplete(client, config, args)
    )
  )

  // 47. implementation_context
  server.registerTool(
    'implementation_context',
    {
      description:
        'Load the bounded run summary for an implementing agent: issue, run, targets, accepted decisions, criteria, step summary, development links, and verification status.',
      inputSchema: implementationContextSchema,
      outputSchema: implementationContextOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationContext(client, config, args)
    )
  )

  server.registerTool(
    'development_context',
    {
      description:
        'Read a compact development snapshot: Issue/Run identity, Work Intent, non-blocking tracking warnings, Project Phase and all run-local Implementation Steps, plan, task counts, execution attribution, linked branches/PRs, lifecycle termination readiness, verification facts, and trackingHealth. It omits descriptions, comments, report bodies, and event history. Use this for routine agent context; use implementation_context only when full detail is needed.',
      inputSchema: developmentContextCompactSchema,
      outputSchema: developmentContextCompactOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDevelopmentContextCompact(client, config, args)
    )
  )

  server.registerTool(
    'implementation_tasks_list',
    {
      description:
        'List durable issue-owned implementation tasks by issue, or include the current run attempt by passing a run ID. Project Task Lists remain separate.',
      inputSchema: implementationTasksListSchema,
      outputSchema: implementationTasksListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationTasksList(client, config, args)
    )
  )

  server.registerTool(
    'implementation_tasks_create',
    {
      description:
        'Create durable issue-owned implementation work. Optionally attach an attempt to a run with runId. Requires the projects:write scope.',
      inputSchema: implementationTasksCreateSchema,
      outputSchema: implementationTaskOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationTasksCreate(client, config, args)
    )
  )

  server.registerTool(
    'implementation_tasks_sync',
    {
      description:
        'Synchronize one harness-native task snapshot to durable issue tasks. Identity is stable per harness session, native list, and external task ID. Repeated snapshots are idempotent; older revisions are rejected. Set authoritative only when the snapshot is complete. Requires the projects:write scope.',
      inputSchema: implementationTasksSyncSchema,
      outputSchema: implementationTasksSyncOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationTasksSync(client, config, args)
    )
  )

  server.registerTool(
    'development_policy_get',
    {
      description:
        'Read project development tracking policy, including tracking level, plan/task sync, brief/report, verification, documentation impact, and repository bootstrap rules.',
      inputSchema: developmentPolicyGetSchema,
      outputSchema: developmentPolicyOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDevelopmentPolicyGet(client, config, args)
    )
  )

  server.registerTool(
    'development_policy_update',
    {
      description:
        'Update project development policy, including semantic WorkItemType role mappings used for work intake. Transcript and trace settings control human-only archival outside model context and remain off unless the user explicitly enables them. Archived bodies are not readable through MCP. Requires the projects:write scope.',
      inputSchema: developmentPolicyUpdateSchema,
      outputSchema: developmentPolicyOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDevelopmentPolicyUpdate(client, config, args)
    )
  )

  server.registerTool(
    'development_policy_adopt_v2',
    {
      description:
        'Explicitly adopt tracking policy v2 for a Project. This migration action sets the v2 contract and reconciliation requirement while preserving other policy choices; it affects future Runs because existing Runs retain their snapshots. Requires the projects:write scope.',
      inputSchema: developmentPolicyAdoptV2Schema,
      outputSchema: developmentPolicyOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDevelopmentPolicyAdoptV2(client, config, args)
    )
  )

  server.registerTool(
    'implementation_plan_get',
    {
      description:
        'Read the current durable issue-owned implementation plan. The body is omitted by default; set includeBody only when the plan detail is needed.',
      inputSchema: implementationPlansGetSchema,
      outputSchema: implementationPlanOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationPlansGet(client, config, args)
    )
  )

  server.registerTool(
    'implementation_plan_upsert',
    {
      description:
        'Create or revise the Issue-owned implementation approach. Each write creates an immutable Wiki-backed revision of the same plan page; changed approaches stay active, and superseded means replacement by another page. Never create a superseded Phase to preserve a prior plan. Titles stay subject-only (no "Implementation Plan" affix). Optionally pin the revision to a Run. Requires the projects:write scope.',
      inputSchema: implementationPlansUpsertSchema,
      outputSchema: implementationPlanOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationPlansUpsert(client, config, args)
    )
  )

  server.registerTool(
    'implementation_plan_history',
    {
      description:
        'List durable plan revisions for an issue without returning every plan body.',
      inputSchema: implementationPlansHistorySchema,
      outputSchema: implementationPlansHistoryOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationPlansHistory(client, config, args)
    )
  )

  // 48. implementation_handoff
  server.registerTool(
    'implementation_handoff',
    {
      description:
        'Load the run handoff summary: where things stand, open briefs, failing checks, and next actions for continuing the run.',
      inputSchema: implementationHandoffSchema,
      outputSchema: implementationHandoffOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationHandoff(client, config, args)
    )
  )

  // 49. implementation_steps_list
  server.registerTool(
    'implementation_steps_list',
    {
      description:
        'List Implementation Steps (run-local execution stages, never Project Phases) for an implementation Run in position order.',
      inputSchema: implementationStepsListSchema,
      outputSchema: implementationStepsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationStepsList(client, config, args)
    )
  )

  // 50. implementation_steps_create
  server.registerTool(
    'implementation_steps_create',
    {
      description:
        'Add an Implementation Step (run-local execution stage, never a Project Phase) to an implementation Run. Requires the projects:write scope.',
      inputSchema: implementationStepsCreateSchema,
      outputSchema: implementationStepOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationStepsCreate(client, config, args)
    )
  )

  // 51. implementation_steps_get
  server.registerTool(
    'implementation_steps_get',
    {
      description:
        'Retrieve one Implementation Step (run-local execution stage, never a Project Phase) with its status and position.',
      inputSchema: implementationStepsGetSchema,
      outputSchema: implementationStepOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationStepsGet(client, config, args)
    )
  )

  // 52. implementation_steps_update
  server.registerTool(
    'implementation_steps_update',
    {
      description:
        'Update an Implementation Step (run-local execution stage, never a Project Phase). Requires the projects:write scope.',
      inputSchema: implementationStepsUpdateSchema,
      outputSchema: implementationStepOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationStepsUpdate(client, config, args)
    )
  )

  // 53. implementation_steps_delete
  server.registerTool(
    'implementation_steps_delete',
    {
      description:
        'Delete an implementation step. Requires the projects:write scope.',
      inputSchema: implementationStepsDeleteSchema,
      outputSchema: implementationStepDeletedOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationStepsDelete(client, config, args)
    )
  )

  // 54. implementation_briefs_list
  server.registerTool(
    'implementation_briefs_list',
    {
      description: 'List dispatchable briefs for an implementation run.',
      inputSchema: implementationBriefsListSchema,
      outputSchema: implementationBriefsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefsList(client, config, args)
    )
  )

  // 55. implementation_briefs_create
  server.registerTool(
    'implementation_briefs_create',
    {
      description:
        'Create a bounded worker instruction with scope, forbidden paths, and optional continuation, follow-up, or replacement lineage. Executed Brief instructions are immutable; create a successor when instructions change. Requires the projects:write scope.',
      inputSchema: implementationBriefsCreateSchema,
      outputSchema: implementationBriefOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefsCreate(client, config, args)
    )
  )

  // 56. implementation_briefs_get
  server.registerTool(
    'implementation_briefs_get',
    {
      description:
        'Retrieve one implementation brief with its scope and status.',
      inputSchema: implementationBriefsGetSchema,
      outputSchema: implementationBriefOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefsGet(client, config, args)
    )
  )

  // 57. implementation_briefs_update
  server.registerTool(
    'implementation_briefs_update',
    {
      description:
        'Update an implementation brief. Requires the projects:write scope.',
      inputSchema: implementationBriefsUpdateSchema,
      outputSchema: implementationBriefOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefsUpdate(client, config, args)
    )
  )

  // 58. implementation_briefs_delete
  server.registerTool(
    'implementation_briefs_delete',
    {
      description:
        'Delete an implementation brief. Requires the projects:write scope.',
      inputSchema: implementationBriefsDeleteSchema,
      outputSchema: implementationBriefDeletedOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefsDelete(client, config, args)
    )
  )

  // 59. implementation_brief_context
  server.registerTool(
    'implementation_brief_context',
    {
      description:
        'Load the bounded dispatch markdown for one brief: objective, accepted decisions, scope, read list, deliverables, forbidden paths, dependencies, acceptance criteria, verification, and the report contract. Prefer this over implementation_briefs_get when dispatching an implementing agent.',
      inputSchema: implementationBriefContextSchema,
      outputSchema: implementationBriefContextOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationBriefContext(client, config, args)
    )
  )

  // 60. implementation_decisions_list
  server.registerTool(
    'implementation_decisions_list',
    {
      description: 'List decisions recorded for an implementation run.',
      inputSchema: implementationDecisionsListSchema,
      outputSchema: implementationDecisionsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationDecisionsList(client, config, args)
    )
  )

  // 61. implementation_decisions_create
  server.registerTool(
    'implementation_decisions_create',
    {
      description:
        'Record a decision for an implementation run. Requires the projects:write scope.',
      inputSchema: implementationDecisionsCreateSchema,
      outputSchema: implementationDecisionOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationDecisionsCreate(client, config, args)
    )
  )

  // 62. implementation_decisions_get
  server.registerTool(
    'implementation_decisions_get',
    {
      description:
        'Retrieve one implementation decision with its status and rationale.',
      inputSchema: implementationDecisionsGetSchema,
      outputSchema: implementationDecisionOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationDecisionsGet(client, config, args)
    )
  )

  // 63. implementation_decisions_update
  server.registerTool(
    'implementation_decisions_update',
    {
      description:
        'Update an implementation decision. Superseding requires supersededById pointing at another decision in the same run. Requires the projects:write scope.',
      inputSchema: implementationDecisionsUpdateSchema,
      outputSchema: implementationDecisionOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleImplementationDecisionsUpdate(client, config, args)
    )
  )

  // 64. agent_execution_create
  server.registerTool(
    'agent_execution_create',
    {
      description:
        'Record an agent execution (orchestrator, implementer, reviewer, researcher, or verifier) against a run. Record the exact model variant and reasoning effort reported by the harness; use the precise catalog model key and preserve a more detailed raw identifier when available. Keep model, provider, harness, and reasoning effort distinct. Requires the projects:write scope.',
      inputSchema: agentExecutionCreateSchema,
      outputSchema: agentExecutionOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionCreate(client, config, args)
    )
  )

  server.registerTool(
    'agent_execution_context',
    {
      description:
        'Load the deterministic work context for an execution: the execution, its run, issue, assigned brief/step, parent execution, granted capabilities, and reporting expectations. Defaults to the calling execution.',
      inputSchema: agentExecutionContextSchema,
      outputSchema: agentExecutionContextOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionContext(client, config, args)
    )
  )

  server.registerTool(
    'agent_execution_delegate',
    {
      description:
        'Delegate a child execution of the calling execution. The child inherits the parent run; the parent must equal the authenticated caller, delegation depth is bounded, and assigned step/brief must belong to the granted run. Requires the projects:write scope.',
      inputSchema: agentExecutionDelegateSchema,
      outputSchema: agentExecutionOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionDelegate(client, config, args)
    )
  )

  server.registerTool(
    'delegation_token_create',
    {
      description:
        'Issue a short-lived delegation token credentialing a worker execution. The token binds run/project/issue scope and an optional capability subset; the raw token is returned once and only its hash is stored. Requires the projects:write scope.',
      inputSchema: delegationTokenCreateSchema,
      outputSchema: delegationTokenCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDelegationTokenCreate(client, config, args)
    )
  )

  server.registerTool(
    'delegation_token_revoke',
    {
      description:
        'Revoke a delegation token by ID. Revoked tokens fail verification immediately. Requires the projects:write scope.',
      inputSchema: delegationTokenRevokeSchema,
      outputSchema: delegationTokenRevokeOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleDelegationTokenRevoke(client, config, args)
    )
  )

  // 65. agent_execution_update
  server.registerTool(
    'agent_execution_update',
    {
      description:
        'Update an agent execution status or harness metadata. Requires the projects:write scope.',
      inputSchema: agentExecutionUpdateSchema,
      outputSchema: agentExecutionOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionUpdate(client, config, args)
    )
  )

  // 66. agent_execution_report (compatibility: legacy projection writer;
  // prefer agent_execution_report_submit for first-class reports)
  server.registerTool(
    'agent_execution_report',
    {
      description:
        'Submit an execution report. A partial outcome keeps the execution running; completed or failed outcomes finish it. Requires the projects:write scope.',
      inputSchema: agentExecutionReportSchema,
      outputSchema: agentExecutionOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionReport(client, config, args)
    )
  )

  // 66a. agent_execution_reports_list
  server.registerTool(
    'agent_execution_reports_list',
    {
      description:
        'List first-class execution reports with project, issue, run, execution, kind, role, model, harness, route, outcome, status, and date filters. Returns summaries without report bodies.',
      inputSchema: agentExecutionReportsListSchema,
      outputSchema: agentExecutionReportsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionReportsList(client, config, args)
    )
  )

  // 66b. agent_execution_report_get
  server.registerTool(
    'agent_execution_report_get',
    {
      description: 'Retrieve a single first-class execution report by ID.',
      inputSchema: agentExecutionReportGetSchema,
      outputSchema: agentExecutionReportOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionReportGet(client, config, args)
    )
  )

  // 66d. ai_catalog_models_list
  server.registerTool(
    'ai_catalog_models_list',
    {
      description:
        'List AI catalogue models with provider, family, lifecycle, reasoning-support, and text filters. Capability discovery only.',
      inputSchema: aiCatalogModelsListSchema,
      outputSchema: aiCatalogEntriesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogModelsList(client, config, args)
    )
  )

  // 66e. ai_catalog_model_get
  server.registerTool(
    'ai_catalog_model_get',
    {
      description: 'Retrieve a single AI catalogue model by key.',
      inputSchema: aiCatalogModelGetSchema,
      outputSchema: aiCatalogEntryOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogModelGet(client, config, args)
    )
  )

  // 66f. ai_catalog_harnesses_list
  server.registerTool(
    'ai_catalog_harnesses_list',
    {
      description:
        'List AI catalogue harnesses with organization, kind, capability, and text filters. Capability discovery only.',
      inputSchema: aiCatalogHarnessesListSchema,
      outputSchema: aiCatalogEntriesOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogHarnessesList(client, config, args)
    )
  )

  // 66g. ai_catalog_harness_get
  server.registerTool(
    'ai_catalog_harness_get',
    {
      description: 'Retrieve a single AI catalogue harness by key.',
      inputSchema: aiCatalogHarnessGetSchema,
      outputSchema: aiCatalogEntryOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogHarnessGet(client, config, args)
    )
  )

  // 66h. ai_catalog_runtime_options_get
  server.registerTool(
    'ai_catalog_runtime_options_get',
    {
      description:
        'Inspect the runtime controls a harness exposes for a model and route (reasoning levels, variants, service tiers). Capability discovery only, not a recommendation.',
      inputSchema: aiCatalogRuntimeOptionsGetSchema,
      outputSchema: aiCatalogRuntimeOptionsOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogRuntimeOptionsGet(client, config, args)
    )
  )

  // 66i. ai_catalog_attribution_resolve
  server.registerTool(
    'ai_catalog_attribution_resolve',
    {
      description:
        'Resolve harness, model, and route keys to their catalogue records and inferred provider.',
      inputSchema: aiCatalogAttributionResolveSchema,
      outputSchema: aiCatalogAttributionOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAiCatalogAttributionResolve(client, config, args)
    )
  )

  // 66c. agent_execution_report_submit
  server.registerTool(
    'agent_execution_report_submit',
    {
      description:
        'Submit a first-class execution report (partial or final). Retrying with the same sourceRef returns the existing report instead of duplicating it. Requires the projects:write scope.',
      inputSchema: agentExecutionReportSubmitSchema,
      outputSchema: agentExecutionReportOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAgentExecutionReportSubmit(client, config, args)
    )
  )

  // 67. verification_check_create
  server.registerTool(
    'verification_check_create',
    {
      description:
        'Record a verification check (typecheck, lint, tests, build, or review) for a run. Requires the projects:write scope.',
      inputSchema: verificationCheckCreateSchema,
      outputSchema: verificationCheckOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleVerificationCheckCreate(client, config, args)
    )
  )

  // 68. verification_check_update
  server.registerTool(
    'verification_check_update',
    {
      description:
        'Update a verification check, including follow-up verification after a Run terminates. Passing or failing stamps verifiedAt automatically; failed or pending checks remain visible in trackingHealth without blocking Run termination. Requires the projects:write scope.',
      inputSchema: verificationCheckUpdateSchema,
      outputSchema: verificationCheckOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleVerificationCheckUpdate(client, config, args)
    )
  )

  // 69. acceptance_criteria_list
  server.registerTool(
    'acceptance_criteria_list',
    {
      description: 'List acceptance criteria for an issue in position order.',
      inputSchema: acceptanceCriteriaListSchema,
      outputSchema: acceptanceCriteriaListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAcceptanceCriteriaList(client, config, args)
    )
  )

  // 70. acceptance_criteria_create
  server.registerTool(
    'acceptance_criteria_create',
    {
      description:
        'Add an acceptance criterion to an issue. Every criterion must pass or be waived before the run completes. Requires the projects:write scope.',
      inputSchema: acceptanceCriteriaCreateSchema,
      outputSchema: acceptanceCriterionOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAcceptanceCriteriaCreate(client, config, args)
    )
  )

  // 71. acceptance_criteria_get
  server.registerTool(
    'acceptance_criteria_get',
    {
      description:
        'Retrieve one acceptance criterion with its verification status.',
      inputSchema: acceptanceCriteriaGetSchema,
      outputSchema: acceptanceCriterionOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAcceptanceCriteriaGet(client, config, args)
    )
  )

  // 72. acceptance_criteria_update
  server.registerTool(
    'acceptance_criteria_update',
    {
      description:
        'Update an acceptance criterion, including verification status and attribution. Requires the projects:write scope.',
      inputSchema: acceptanceCriteriaUpdateSchema,
      outputSchema: acceptanceCriterionOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAcceptanceCriteriaUpdate(client, config, args)
    )
  )

  // 73. acceptance_criteria_delete
  server.registerTool(
    'acceptance_criteria_delete',
    {
      description:
        'Delete an acceptance criterion. Requires the projects:write scope.',
      inputSchema: acceptanceCriteriaDeleteSchema,
      outputSchema: acceptanceCriterionDeletedOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleAcceptanceCriteriaDelete(client, config, args)
    )
  )
}
