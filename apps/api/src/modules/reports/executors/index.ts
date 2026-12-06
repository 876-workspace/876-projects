import type { ProjectsReportKey } from '@876/projects/reports'

import { blockedIssuesExecutor } from './blocked-issues.js'
import { budgetVarianceExecutor } from './budget-variance.js'
import { deliveryExecutor } from './delivery.js'
import { executionDetailsExecutor } from './execution-details.js'
import { executionRetriesExecutor } from './execution-retries.js'
import { executionSummaryExecutor } from './execution-summary.js'
import { goalProgressExecutor } from './goal-progress.js'
import { harnessUsageExecutor } from './harness-usage.js'
import { issueAgingExecutor } from './issue-aging.js'
import { issueCycleTimeExecutor } from './issue-cycle-time.js'
import { issueDetailsExecutor } from './issue-details.js'
import { issueSummaryExecutor } from './issue-summary.js'
import { modelUsageExecutor } from './model-usage.js'
import { orchestrationExecutor } from './orchestration.js'
import { overdueIssuesExecutor } from './overdue-issues.js'
import { projectHealthExecutor } from './project-health.js'
import { projectProgressExecutor } from './project-progress.js'
import { providerUsageExecutor } from './provider-usage.js'
import { routeUsageExecutor } from './route-usage.js'
import { scopeChangesExecutor } from './scope-changes.js'
import { timeDetailsExecutor } from './time-details.js'
import { timeSummaryExecutor } from './time-summary.js'
import { usageExecutor } from './usage-rows.js'
import { workloadExecutor } from './workload.js'
import type { ReportExecutor } from './types.js'

/** One executor per registered report key. */
export const reportExecutors: Record<ProjectsReportKey, ReportExecutor> = {
  'issue-summary': issueSummaryExecutor,
  'issue-details': issueDetailsExecutor,
  'issue-aging': issueAgingExecutor,
  'blocked-issues': blockedIssuesExecutor,
  'overdue-issues': overdueIssuesExecutor,
  'project-health': projectHealthExecutor,
  'project-progress': projectProgressExecutor,
  'goal-progress': goalProgressExecutor,
  'scope-changes': scopeChangesExecutor,
  'issue-cycle-time': issueCycleTimeExecutor,
  'time-summary': timeSummaryExecutor,
  'time-details': timeDetailsExecutor,
  'budget-variance': budgetVarianceExecutor,
  workload: workloadExecutor,
  delivery: deliveryExecutor,
  'execution-summary': executionSummaryExecutor,
  'execution-details': executionDetailsExecutor,
  'execution-retries': executionRetriesExecutor,
  'developer-usage': usageExecutor('model-developer'),
  'family-root-usage': usageExecutor('model-family-root'),
  'family-usage': usageExecutor('model-family'),
  'model-usage': modelUsageExecutor,
  'effort-usage': usageExecutor('reasoning'),
  'model-effort-usage': usageExecutor('model-effort'),
  'harness-usage': harnessUsageExecutor,
  'provider-usage': providerUsageExecutor,
  'route-usage': routeUsageExecutor,
  orchestration: orchestrationExecutor,
}
