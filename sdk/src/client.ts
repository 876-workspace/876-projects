import { createAgentSessionsResource } from './resources/agent-sessions.js'
import { createLiveResource } from './resources/live.js'
import { createCustomerResources } from './resources/customers/index.js'
import { createDeliveryLibraryResource } from './resources/delivery-library/delivery-library.js'
import { createAgentConfigurationResource } from './resources/agent-configuration.js'
import { createProjectsAuthResource } from './auth.js'
import { createHostResources } from './resources/host.js'
import { createWorkspaceAnnouncementsResource } from './resources/workspace-announcements.js'
import { createModulesResource } from './resources/modules.js'
import { createTeamsResource } from './resources/teams.js'
import { createTeamCyclesResource } from './resources/team-cycles.js'
import { createTeamTriageResource } from './resources/team-triage.js'
import { createProjectTeamsResource } from './resources/project-teams.js'
import { createProjectCollaboratorsResource } from './resources/project-collaborators.js'
import { createDocsTeamspacesResource } from './resources/docs-teamspaces.js'
import { createGuidanceResource } from './resources/guidance.js'
import { createPreferencesResource } from './resources/preferences.js'
import { createAppFrameResource } from './resources/app-frame.js'
import { createReviewsResource } from './resources/reviews.js'
import { createCodeResource } from './resources/code.js'
import { createExternalWorkItemsResource } from './resources/external-work-items.js'
import { createSoftwareResource } from './resources/software.js'
import { createKnowledgeResource } from './resources/knowledge.js'
import { createDocsResource } from './resources/docs.js'
import { createPlanArtifactsResource } from './resources/plan-artifacts.js'
import { createPlansResource } from './resources/plans.js'
import { createRecordAttachmentsResource } from './resources/record-attachments.js'

import { createCommentsResource } from './resources/comments.js'
import { createCustomFieldsResource } from './resources/custom-fields.js'
import { createCustomModulesResource } from './resources/custom-modules.js'
import { createCustomFieldValuesResource } from './resources/custom-field-values.js'
import { createIssuesResource } from './resources/issues.js'
import { createIssueDependenciesResource } from './resources/issue-dependencies.js'
import { createProjectDependenciesResource } from './resources/project-dependencies.js'
import { createIssueRelationsResource } from './resources/issue-relations.js'
import { createLabelsResource } from './resources/labels.js'
import { createCapturesResource } from './resources/captures.js'
import { createDevelopmentLinksResource } from './resources/development-links.js'
import { createDeliveryResource } from './resources/delivery.js'
import { createLayoutsResource } from './resources/layouts.js'
import { createProjectCustomFieldsResource } from './resources/project-custom-fields.js'
import { createBaselinesResource } from './resources/baselines.js'
import { createBudgetsResource } from './resources/budgets.js'
import { createCapacityResource } from './resources/capacity.js'
import { createProjectBillingResource } from './resources/project-billing.js'
import { createRatesResource } from './resources/rates.js'
import { createReportsResource } from './resources/reports.js'
import { createCalendarResource } from './resources/calendar.js'
import { createEventsResource } from './resources/events.js'
import { createMyWorkResource } from './resources/my-work.js'
import { createRuntimeResource } from './resources/runtime.js'
import { createRemindersResource } from './resources/reminders.js'
import { createTimeEntriesResource } from './resources/time-entries.js'
import { createTimesheetsResource } from './resources/timesheets.js'
import { createCyclesResource } from './resources/cycles.js'
import { createGanttResource } from './resources/gantt.js'
import { createGoalsResource } from './resources/goals.js'
import { createTaskListsResource } from './resources/task-lists.js'
import { createPresetsResource } from './resources/presets.js'
import { createMembersResource } from './resources/members.js'
import { createProjectsResource } from './resources/projects.js'
import { createIssueIntakeResource } from './resources/issue-intake.js'
import { createIssueTemplatesResource } from './resources/issue-templates.js'
import { createProjectTemplatesResource } from './resources/project-templates.js'
import { createTenantsResource } from './resources/tenants.js'
import { createAutomationRulesResource } from './resources/automation-rules.js'
import { createActivityResource } from './resources/activity.js'
import { createClientGrantsResource } from './resources/client-grants.js'
import { createDiscussionsResource } from './resources/discussions.js'
import { createResourcePinsResource } from './resources/resource-pins.js'
import { createListViewsResource } from './resources/list-views.js'
import { createSavedViewsResource } from './resources/saved-views.js'
import { createInitiativesResource } from './resources/initiatives.js'
import { createStatusUpdatesResource } from './resources/status-updates.js'
import { createFollowersResource } from './resources/followers.js'
import { createReactionsResource } from './resources/reactions.js'
import { createNotificationsResource } from './resources/notifications.js'
import { createWorkflowStatesResource } from './resources/workflow-states.js'
import { createHomeDashboardResource } from './resources/home-dashboard.js'
import { createDashboardLayoutsResource } from './resources/dashboard-layouts.js'
import { createMetricsResource } from './resources/metrics.js'
import { createSuggestionsResource } from './resources/suggestions.js'
import { createWorkflowsResource } from './resources/workflows.js'
import { createWorkItemTypesResource } from './resources/work-item-types.js'
import {
  createChangeEntriesResource,
  createDeploymentsResource,
  createReleasesResource,
  createReleaseUnitsResource,
} from './resources/releases.js'
import { buildExtensionResources } from './extensions/resources.js'
import { buildRuntime, type Runtime } from './runtime.js'
import type { ClientOptions } from './types.js'

function createBaseProjectsClient(runtime: Runtime) {
  return {
    auth: createProjectsAuthResource(runtime),
    agentConfiguration: createAgentConfigurationResource(runtime),
    host: createHostResources(runtime),
    teams: createTeamsResource(runtime),
    teamCycles: createTeamCyclesResource(runtime),
    teamTriage: createTeamTriageResource(runtime),
    docsTeamspaces: createDocsTeamspacesResource(runtime),
    projectTeams: createProjectTeamsResource(runtime),
    projectCollaborators: createProjectCollaboratorsResource(runtime),
    modules: createModulesResource(runtime),
    issueIntake: createIssueIntakeResource(runtime),
    workspaceAnnouncements: createWorkspaceAnnouncementsResource(runtime),
    guidance: createGuidanceResource(runtime),
    preferences: createPreferencesResource(runtime),
    appFrame: createAppFrameResource(runtime),
    reviews: createReviewsResource(runtime),
    tenants: createTenantsResource(runtime),
    projects: createProjectsResource(runtime),
    members: createMembersResource(runtime),
    projectDependencies: createProjectDependenciesResource(runtime),
    software: createSoftwareResource(runtime),
    knowledge: createKnowledgeResource(runtime),
    docs: createDocsResource(runtime),
    projectTemplates: createProjectTemplatesResource(runtime),
    issueTemplates: createIssueTemplatesResource(runtime),
    issues: createIssuesResource(runtime),
    issueRelations: createIssueRelationsResource(runtime),
    issueDependencies: createIssueDependenciesResource(runtime),
  }
}

/** Middle part of the base client, split so each inferred type stays serializable in declarations. */
function createBaseProjectsClientMiddle(runtime: Runtime) {
  return {
    labels: createLabelsResource(runtime),
    captures: createCapturesResource(runtime),
    developmentLinks: createDevelopmentLinksResource(runtime),
    externalWorkItems: createExternalWorkItemsResource(runtime),
    code: createCodeResource(runtime),
    delivery: createDeliveryResource(runtime),
    runs: createDeliveryResource(runtime, 'runs'),
    agentSessions: createAgentSessionsResource(runtime),
    live: createLiveResource(runtime),
    layouts: createLayoutsResource(runtime),
    projectCustomFields: createProjectCustomFieldsResource(runtime),
    comments: createCommentsResource(runtime),
    workItemTypes: createWorkItemTypesResource(runtime),
    workflowStates: createWorkflowStatesResource(runtime),
    homeDashboard: createHomeDashboardResource(runtime),
    dashboardLayouts: createDashboardLayoutsResource(runtime),
    metrics: createMetricsResource(runtime),
    suggestions: createSuggestionsResource(runtime),
    workflows: createWorkflowsResource(runtime),
    automationRules: createAutomationRulesResource(runtime),
    notifications: createNotificationsResource(runtime),
    followers: createFollowersResource(runtime),
    reactions: createReactionsResource(runtime),
    activity: createActivityResource(runtime),
    discussions: createDiscussionsResource(runtime),
    initiatives: createInitiativesResource(runtime),
    statusUpdates: createStatusUpdatesResource(runtime),
    resourcePins: createResourcePinsResource(runtime),
    savedViews: createSavedViewsResource(runtime),
    listViews: createListViewsResource(runtime),
    plans: createPlansResource(runtime),
    planArtifacts: createPlanArtifactsResource(runtime),
    recordAttachments: createRecordAttachmentsResource(runtime),
  }
}

/** Second half of the base client, split so each inferred type stays serializable in declarations. */
function createBaseProjectsClientRest(runtime: Runtime) {
  return {
    clientGrants: createClientGrantsResource(runtime),
    goals: createGoalsResource(runtime),
    taskLists: createTaskListsResource(runtime),
    cycles: createCyclesResource(runtime),
    releases: createReleasesResource(runtime),
    releaseUnits: createReleaseUnitsResource(runtime),
    changeEntries: createChangeEntriesResource(runtime),
    deployments: createDeploymentsResource(runtime),
    customFields: createCustomFieldsResource(runtime),
    customModules: createCustomModulesResource(runtime),
    customFieldValues: createCustomFieldValuesResource(runtime),
    presets: createPresetsResource(runtime),
    gantt: createGanttResource(runtime),
    baselines: createBaselinesResource(runtime),
    projectBilling: createProjectBillingResource(runtime),
    budgets: createBudgetsResource(runtime),
    capacity: createCapacityResource(runtime),
    rates: createRatesResource(runtime),
    reports: createReportsResource(runtime),
    events: createEventsResource(runtime),
    reminders: createRemindersResource(runtime),
    timeEntries: createTimeEntriesResource(runtime),
    timesheets: createTimesheetsResource(runtime),
    calendar: createCalendarResource(runtime),
    myWork: createMyWorkResource(runtime),
    runtime: createRuntimeResource(runtime),
    /** Resources a hosted distribution registers at build time; empty in Community. */
    extensions: buildExtensionResources(runtime),
  }
}

export type ProjectsClient = ReturnType<typeof createBaseProjectsClient> &
  ReturnType<typeof createBaseProjectsClientMiddle> &
  ReturnType<typeof createBaseProjectsClientRest> &
  ReturnType<typeof createCustomerResources> & {
    deliveryLibrary: ReturnType<typeof createDeliveryLibraryResource>
  }

export function createProjectsClient(options: ClientOptions): ProjectsClient {
  const runtime = buildRuntime(options)
  return {
    ...createBaseProjectsClient(runtime),
    ...createBaseProjectsClientMiddle(runtime),
    ...createBaseProjectsClientRest(runtime),
    ...createCustomerResources(runtime),
    deliveryLibrary: createDeliveryLibraryResource(runtime),
  }
}
