import { countIssues, type IssuePredicate } from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'

const issueRunner =
  (predicate: IssuePredicate): MetricRunner =>
  (input) =>
    countIssues(input, predicate)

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
}
