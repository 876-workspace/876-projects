import { codeClient } from './code.js'
import { externalWorkItemsClient } from './external-work-items.js'
import { softwareClient } from './software.js'
import { dailyReviewClient } from './daily-review.js'
import { docsClient } from './docs.js'
import { appMemberships } from './app-memberships.js'
import { baselinesClient } from './baselines.js'
import { cyclesClient } from './cycles.js'
import { deliveryClient } from './delivery.js'
import { eventsClient } from './events.js'
import { financeClient } from './finance.js'
import { automationRulesClient } from './automation.js'
import {
  customModuleFieldsClient,
  customModuleLinksClient,
  customModulesClient,
  customModuleStatusesClient,
  customRecordsClient,
  dashboardWidgetsClient,
} from './custom-modules.js'
import { layoutsClient } from './layouts.js'
import { notificationsClient } from './notifications.js'
import { goalCustomFieldsClient } from './goal-custom-fields.js'
import { projectCustomFieldsClient } from './project-custom-fields.js'
import {
  commentsClient,
  customFieldsClient,
  issuesClient,
  labelsClient,
  goalsClient,
  projectsClient,
  workItemTypesClient,
  workflowStatesClient,
} from './projects.js'
import {
  clientGrantsClient,
  discussionsClient,
  followsClient,
  visibilityClient,
} from './collaboration.js'
import { onboarding } from './onboarding.js'
import { remindersClient } from './reminders.js'
import { reviewsClient } from './reviews.js'
import { workflowsClient } from './workflows.js'
import {
  importJobsClient,
  integrationClientsClient,
  metricsClient,
  webhookEndpointsClient,
} from './integration.js'
import { taskListsClient } from './task-lists.js'
import { templatesClient } from './templates.js'

export const client = {
  code: codeClient,
  externalWorkItems: externalWorkItemsClient,
  appMemberships,
  onboarding,
  projects: projectsClient,
  software: softwareClient,
  dailyReview: dailyReviewClient,
  docs: docsClient,
  issues: issuesClient,
  goals: goalsClient,
  cycles: cyclesClient,
  delivery: deliveryClient,
  taskLists: taskListsClient,
  goalCustomFields: goalCustomFieldsClient,
  projectCustomFields: projectCustomFieldsClient,
  layouts: layoutsClient,
  workflows: workflowsClient,
  automationRules: automationRulesClient,
  customModules: customModulesClient,
  customModuleFields: customModuleFieldsClient,
  customModuleStatuses: customModuleStatusesClient,
  customRecords: customRecordsClient,
  customModuleLinks: customModuleLinksClient,
  dashboardWidgets: dashboardWidgetsClient,
  notifications: notificationsClient,
  labels: labelsClient,
  comments: commentsClient,
  workItemTypes: workItemTypesClient,
  workflowStates: workflowStatesClient,
  customFields: customFieldsClient,
  baselines: baselinesClient,
  events: eventsClient,
  finance: financeClient,
  reminders: remindersClient,
  reviews: reviewsClient,
  follows: followsClient,
  discussions: discussionsClient,
  clientGrants: clientGrantsClient,
  visibility: visibilityClient,
  templates: templatesClient,
  integrationClients: integrationClientsClient,
  webhookEndpoints: webhookEndpointsClient,
  importJobs: importJobsClient,
  metrics: metricsClient,
}

export { appMemberships } from './app-memberships.js'
export { baselinesClient } from './baselines.js'
export { cyclesClient } from './cycles.js'
export { dailyReviewClient } from './daily-review.js'
export { eventsClient } from './events.js'
export { financeClient } from './finance.js'
export { onboarding } from './onboarding.js'
export { remindersClient } from './reminders.js'
export {
  clientGrantsClient,
  discussionsClient,
  followsClient,
  visibilityClient,
} from './collaboration.js'
export { taskListsClient } from './task-lists.js'
export { templatesClient } from './templates.js'
export { goalCustomFieldsClient } from './goal-custom-fields.js'
export { projectCustomFieldsClient } from './project-custom-fields.js'
export { automationRulesClient } from './automation.js'
export {
  customModuleFieldsClient,
  customModuleLinksClient,
  customModulesClient,
  customModuleStatusesClient,
  customRecordsClient,
  dashboardWidgetsClient,
} from './custom-modules.js'
export { layoutsClient } from './layouts.js'
export { notificationsClient } from './notifications.js'
export { workflowsClient } from './workflows.js'
export {
  importJobsClient,
  integrationClientsClient,
  metricsClient,
  webhookEndpointsClient,
} from './integration.js'
export {
  projectsClient,
  issuesClient,
  goalsClient,
  labelsClient,
  commentsClient,
  workItemTypesClient,
  workflowStatesClient,
  customFieldsClient,
} from './projects.js'
export { workHandoffsClient } from './work-handoffs.js'
