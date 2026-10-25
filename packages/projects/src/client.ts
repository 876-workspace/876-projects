import { createAgentSessionsResource } from './resources/agent-sessions'
import { createHostResources } from './resources/host'
import 'server-only'
import { createModulesResource } from './resources/modules'
import { createTeamsResource } from './resources/teams'
import { createProjectTeamsResource } from './resources/project-teams'
import { createProjectCollaboratorsResource } from './resources/project-collaborators'
import { createDocsTeamspacesResource } from './resources/docs-teamspaces'
import { createGuidanceResource } from './resources/guidance'
import { createExternalWorkItemsResource } from './resources/external-work-items'
import { createSoftwareResource } from './resources/software'
import { createDocsResource } from './resources/docs'
import { createPlanArtifactsResource } from './resources/plan-artifacts'
import { createPlansResource } from './resources/plans'
import { createRecordAttachmentsResource } from './resources/record-attachments'

import { createCommentsResource } from './resources/comments'
import { createCustomFieldsResource } from './resources/custom-fields'
import { createCustomModulesResource } from './resources/custom-modules'
import { createCustomFieldValuesResource } from './resources/custom-field-values'
import { createIssuesResource } from './resources/issues'
import { createIssueDependenciesResource } from './resources/issue-dependencies'
import { createIssueRelationsResource } from './resources/issue-relations'
import { createLabelsResource } from './resources/labels'
import { createCapturesResource } from './resources/captures'
import { createDevelopmentLinksResource } from './resources/development-links'
import { createDeliveryResource } from './resources/delivery'
import { createLayoutsResource } from './resources/layouts'
import { createProjectCustomFieldsResource } from './resources/project-custom-fields'
import { createBaselinesResource } from './resources/baselines'
import { createBudgetsResource } from './resources/budgets'
import { createCapacityResource } from './resources/capacity'
import { createProjectBillingResource } from './resources/project-billing'
import { createRatesResource } from './resources/rates'
import { createReportsResource } from './resources/reports'
import { createCalendarResource } from './resources/calendar'
import { createEventsResource } from './resources/events'
import { createMyWorkResource } from './resources/my-work'
import { createRuntimeResource } from './resources/runtime'
import { createRemindersResource } from './resources/reminders'
import { createTimeEntriesResource } from './resources/time-entries'
import { createTimesheetsResource } from './resources/timesheets'
import { createCyclesResource } from './resources/cycles'
import { createGanttResource } from './resources/gantt'
import { createGoalsResource } from './resources/goals'
import { createTaskListsResource } from './resources/task-lists'
import { createPresetsResource } from './resources/presets'
import { createProjectsResource } from './resources/projects'
import { createProjectTemplatesResource } from './resources/project-templates'
import { createTenantsResource } from './resources/tenants'
import { createAutomationRulesResource } from './resources/automation-rules'
import { createActivityResource } from './resources/activity'
import { createClientGrantsResource } from './resources/client-grants'
import { createDiscussionsResource } from './resources/discussions'
import { createFollowersResource } from './resources/followers'
import { createNotificationsResource } from './resources/notifications'
import { createWorkflowStatesResource } from './resources/workflow-states'
import { createHomeDashboardResource } from './resources/home-dashboard'
import { createWorkflowsResource } from './resources/workflows'
import { createWorkItemTypesResource } from './resources/work-item-types'
import { buildRuntime } from './runtime'
import type { ClientOptions } from './types'

export function create876ProjectsClient(options: ClientOptions) {
  const runtime = buildRuntime(options)
  return {
    host: createHostResources(runtime),
    teams: createTeamsResource(runtime),
    docsTeamspaces: createDocsTeamspacesResource(runtime),
    projectTeams: createProjectTeamsResource(runtime),
    projectCollaborators: createProjectCollaboratorsResource(runtime),
    modules: createModulesResource(runtime),
    guidance: createGuidanceResource(runtime),
    tenants: createTenantsResource(runtime),
    projects: createProjectsResource(runtime),
    software: createSoftwareResource(runtime),
    docs: createDocsResource(runtime),
    projectTemplates: createProjectTemplatesResource(runtime),
    issues: createIssuesResource(runtime),
    issueRelations: createIssueRelationsResource(runtime),
    issueDependencies: createIssueDependenciesResource(runtime),
    labels: createLabelsResource(runtime),
    captures: createCapturesResource(runtime),
    developmentLinks: createDevelopmentLinksResource(runtime),
    externalWorkItems: createExternalWorkItemsResource(runtime),
    delivery: createDeliveryResource(runtime),
    agentSessions: createAgentSessionsResource(runtime),
    layouts: createLayoutsResource(runtime),
    projectCustomFields: createProjectCustomFieldsResource(runtime),
    comments: createCommentsResource(runtime),
    workItemTypes: createWorkItemTypesResource(runtime),
    workflowStates: createWorkflowStatesResource(runtime),
    homeDashboard: createHomeDashboardResource(runtime),
    workflows: createWorkflowsResource(runtime),
    automationRules: createAutomationRulesResource(runtime),
    notifications: createNotificationsResource(runtime),
    followers: createFollowersResource(runtime),
    activity: createActivityResource(runtime),
    discussions: createDiscussionsResource(runtime),
    plans: createPlansResource(runtime),
    planArtifacts: createPlanArtifactsResource(runtime),
    recordAttachments: createRecordAttachmentsResource(runtime),
    clientGrants: createClientGrantsResource(runtime),
    goals: createGoalsResource(runtime),
    taskLists: createTaskListsResource(runtime),
    cycles: createCyclesResource(runtime),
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
  }
}

export type ProjectsClient = ReturnType<typeof create876ProjectsClient>
