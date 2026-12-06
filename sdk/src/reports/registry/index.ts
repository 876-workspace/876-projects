import { createReportRegistry } from '../registry.js'
import {
  developerUsage,
  effortUsage,
  executionDetails,
  executionRetries,
  executionSummary,
  familyRootUsage,
  familyUsage,
  harnessUsage,
  modelEffortUsage,
  modelUsage,
  orchestration,
  providerUsage,
  routeUsage,
} from './executions.js'
import {
  blockedIssues,
  issueAging,
  issueCycleTimeReport,
  issueDetails,
  issueSummary,
  overdueIssues,
  scopeChanges,
  workload,
} from './issues.js'
import {
  budgetVariance,
  delivery,
  goalProgressReport,
  projectHealth,
  projectProgressReport,
} from './projects.js'
import { timeDetails, timeSummary } from './time.js'

export const projectsReportRegistry = createReportRegistry([
  issueSummary,
  issueDetails,
  issueAging,
  blockedIssues,
  overdueIssues,
  projectHealth,
  projectProgressReport,
  goalProgressReport,
  scopeChanges,
  issueCycleTimeReport,
  timeSummary,
  timeDetails,
  budgetVariance,
  workload,
  delivery,
  executionSummary,
  executionDetails,
  executionRetries,
  developerUsage,
  familyRootUsage,
  familyUsage,
  modelUsage,
  effortUsage,
  modelEffortUsage,
  harnessUsage,
  providerUsage,
  routeUsage,
  orchestration,
] as const)

export type ProjectsReportKey =
  | 'issue-summary'
  | 'issue-details'
  | 'issue-aging'
  | 'blocked-issues'
  | 'overdue-issues'
  | 'project-health'
  | 'project-progress'
  | 'goal-progress'
  | 'scope-changes'
  | 'issue-cycle-time'
  | 'time-summary'
  | 'time-details'
  | 'budget-variance'
  | 'workload'
  | 'delivery'
  | 'execution-summary'
  | 'execution-details'
  | 'execution-retries'
  | 'developer-usage'
  | 'family-root-usage'
  | 'family-usage'
  | 'model-usage'
  | 'effort-usage'
  | 'model-effort-usage'
  | 'harness-usage'
  | 'provider-usage'
  | 'route-usage'
  | 'orchestration'
