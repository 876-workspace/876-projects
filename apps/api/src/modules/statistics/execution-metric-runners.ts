import {
  countExecutions,
  type ExecutionPredicate,
} from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'

const executionRunner =
  (predicate: ExecutionPredicate): MetricRunner =>
  (input) =>
    countExecutions(input, predicate)

export const executionMetricRunners: Record<string, MetricRunner> = {
  'executions-running': executionRunner('running'),
  'executions-failed': executionRunner('failed'),
}
