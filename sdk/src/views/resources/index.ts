import type { ResourceViewsDefinition } from '../schemas.js'
import { aiModelViews } from './ai-models.js'
import { decisionViews } from './decisions.js'
import { executionReportViews } from './execution-reports.js'
import { planViews } from './plans.js'
import { releaseViews } from './releases.js'
import { reviewViews } from './reviews.js'
import { runViews } from './runs.js'
import { verificationViews } from './verification.js'
import {
  agreementViews,
  approvalViews,
  clientRequestViews,
  customerDocumentViews,
  customerViews,
  engagementViews,
  renewalViews,
} from './customers.js'
import { captureViews, notificationViews, triageViews } from './intake.js'
import { timeEntryViews, timesheetViews } from './time.js'
import { cycleViews } from './cycles.js'
import { goalViews } from './goals.js'
import { initiativeViews } from './initiatives.js'
import { issueViews } from './issues.js'
import { labelViews } from './labels.js'
import { projectViews } from './projects.js'
import { taskListViews } from './task-lists.js'
import {
  automationRunViews,
  userViews,
  webhookDeliveryViews,
} from './settings.js'
import { teamViews } from './teams.js'
import { updateViews } from './updates.js'

export { CYCLE_STATUSES } from './cycles.js'
export {
  customModuleViews,
  moduleFieldChoices,
  moduleFieldId,
  moduleFieldKey,
  moduleKeyOf,
  moduleResourceKey,
  type ModuleResourceKey,
  type ModuleViewsSource,
} from './custom-modules.js'
export {
  APPROVAL_DECISION_LABELS,
  ENGAGEMENT_STATUS_LABELS,
} from './customers.js'
export { DECISION_STATUS_LABELS } from './decisions.js'
export { PLAN_KIND_LABELS } from './plans.js'
export { TIME_STATUS_LABELS } from './time.js'
export { VERIFICATION_STATUS_LABELS } from './verification.js'
export {
  agreementViews,
  approvalViews,
  captureViews,
  clientRequestViews,
  customerDocumentViews,
  customerViews,
  engagementViews,
  notificationViews,
  renewalViews,
  timeEntryViews,
  timesheetViews,
  triageViews,
  automationRunViews,
  userViews,
  webhookDeliveryViews,
  aiModelViews,
  decisionViews,
  executionReportViews,
  planViews,
  releaseViews,
  reviewViews,
  runViews,
  verificationViews,
  cycleViews,
  goalViews,
  initiativeViews,
  issueViews,
  labelViews,
  projectViews,
  taskListViews,
  teamViews,
  updateViews,
}

/** Every list that has views, by resource key. */
export const RESOURCE_VIEWS: Readonly<Record<string, ResourceViewsDefinition>> =
  Object.fromEntries(
    [
      agreementViews,
      approvalViews,
      captureViews,
      clientRequestViews,
      customerDocumentViews,
      customerViews,
      engagementViews,
      notificationViews,
      renewalViews,
      timeEntryViews,
      timesheetViews,
      triageViews,
      automationRunViews,
      userViews,
      webhookDeliveryViews,
      aiModelViews,
      decisionViews,
      executionReportViews,
      planViews,
      releaseViews,
      reviewViews,
      runViews,
      verificationViews,
      cycleViews,
      goalViews,
      initiativeViews,
      issueViews,
      labelViews,
      projectViews,
      taskListViews,
      teamViews,
      updateViews,
    ].map((definition) => [definition.resource, definition])
  )
