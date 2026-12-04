import { calculateFlow, type FlowPredicate } from './flow-metrics.repository.js'
import type { IssuePredicate } from './datasets/issues.js'
import { countIssues } from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'

const issueRunner =
  (predicate: IssuePredicate): MetricRunner =>
  (input) =>
    countIssues(input, predicate)

const flowRunner =
  (predicate: FlowPredicate): MetricRunner =>
  (input) =>
    calculateFlow(input, predicate)

export const issueMetricRunners: Record<string, MetricRunner> = {
  'issues-open': issueRunner('open'),
  'issues-in-progress': issueRunner('in-progress'),
  'issues-blocked': issueRunner('blocked'),
  'issues-overdue': issueRunner('overdue'),
  'issues-due-soon': issueRunner('due-soon'),
  'issues-unassigned': issueRunner('unassigned'),
  'issues-unestimated': issueRunner('unestimated'),
  'issues-created': issueRunner('created'),
  'issues-completed': issueRunner('completed'),
  'issue-cycle-time': flowRunner('cycle-time'),
  'issue-lead-time': flowRunner('lead-time'),
  'issues-reopened': flowRunner('reopened'),
  'issue-reopen-rate': flowRunner('reopen-rate'),
  'scope-added': flowRunner('scope-added'),
  'scope-removed': flowRunner('scope-removed'),
  'time-in-status': flowRunner('time-in-status'),
}
