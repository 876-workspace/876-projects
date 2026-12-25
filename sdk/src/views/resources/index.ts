import type { ResourceViewsDefinition } from '../schemas.js'
import { aiModelViews } from './ai-models.js'
import { decisionViews } from './decisions.js'
import { executionReportViews } from './execution-reports.js'
import { planViews } from './plans.js'
import { releaseViews } from './releases.js'
import { reviewViews } from './reviews.js'
import { runViews } from './runs.js'
import { verificationViews } from './verification.js'
import { cycleViews } from './cycles.js'
import { goalViews } from './goals.js'
import { initiativeViews } from './initiatives.js'
import { issueViews } from './issues.js'
import { labelViews } from './labels.js'
import { projectViews } from './projects.js'
import { taskListViews } from './task-lists.js'
import { teamViews } from './teams.js'
import { updateViews } from './updates.js'

export { CYCLE_STATUSES } from './cycles.js'
export { DECISION_STATUS_LABELS } from './decisions.js'
export { PLAN_KIND_LABELS } from './plans.js'
export { VERIFICATION_STATUS_LABELS } from './verification.js'
export {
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
