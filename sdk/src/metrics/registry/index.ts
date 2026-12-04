import { createMetricRegistry } from '../registry.js'
import { executionsFailed, executionsRunning } from './executions.js'
import {
  executionOutcomes,
  executionQueueWait,
  executionSuccessRate,
  executionsMissingReport,
  executionsPerIssue,
  executionsQueued,
  quotaRemaining,
  workerSlotsFree,
  workersConfirmedRunning,
} from './fleet.js'
import { goalsOpen } from './goals.js'
import {
  executionsRecorded,
  organizationsActive,
  usersActive,
} from './platform.js'
import {
  issuesBlocked,
  issuesCompleted,
  issuesCreated,
  issuesDueSoon,
  issuesInProgress,
  issuesOpen,
  issuesOverdue,
  issuesUnassigned,
  issuesUnestimated,
  issueCycleTime,
  issueLeadTime,
  issueReopenRate,
  issuesReopened,
  scopeAdded,
  scopeRemoved,
  timeInStatus,
} from './issues.js'
import {
  projectCompletion,
  projectScope,
  projectsActive,
  projectsAtRisk,
} from './projects.js'

export const projectsMetricRegistry = createMetricRegistry(
  'projects',
  [
    issuesOpen,
    issuesInProgress,
    issuesBlocked,
    issuesOverdue,
    issuesDueSoon,
    issuesUnassigned,
    issuesUnestimated,
    issuesCreated,
    issuesCompleted,
    issueCycleTime,
    issueLeadTime,
    issuesReopened,
    issueReopenRate,
    scopeAdded,
    scopeRemoved,
    timeInStatus,
    projectScope,
    projectCompletion,
    projectsActive,
    projectsAtRisk,
    goalsOpen,
    executionsRunning,
    executionsFailed,
    workersConfirmedRunning,
    executionsQueued,
    executionQueueWait,
    executionOutcomes,
    executionSuccessRate,
    executionsPerIssue,
    executionsMissingReport,
    workerSlotsFree,
    quotaRemaining,
    organizationsActive,
    usersActive,
    executionsRecorded,
  ] as const,
  {
    categories: [
      { key: 'issues', label: 'Issues' },
      { key: 'projects', label: 'Projects' },
      { key: 'goals', label: 'Goals' },
      { key: 'executions', label: 'Agent sessions' },
      { key: 'fleet', label: 'Fleet' },
      { key: 'platform', label: 'Platform' },
    ],
  }
)
