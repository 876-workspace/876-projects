import { createMetricRegistry } from '../registry.js'
import { executionsFailed, executionsRunning } from './executions.js'
import { goalsOpen } from './goals.js'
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
    projectScope,
    projectCompletion,
    projectsActive,
    projectsAtRisk,
    goalsOpen,
    executionsRunning,
    executionsFailed,
  ] as const,
  {
    categories: [
      { key: 'issues', label: 'Issues' },
      { key: 'projects', label: 'Projects' },
      { key: 'goals', label: 'Goals' },
      { key: 'executions', label: 'Agent sessions' },
    ],
  }
)
