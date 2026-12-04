import {
  calculateExecutionFlow,
  type ExecutionFlowPredicate,
} from './execution-flow.repository.js'
import { fleetMetricRunners } from './fleet-metric-runners.js'
import {
  countExecutions,
  type ExecutionPredicate,
} from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'

const executionRunner =
  (predicate: ExecutionPredicate): MetricRunner =>
  (input) =>
    countExecutions(input, predicate)

const flowRunner =
  (predicate: ExecutionFlowPredicate): MetricRunner =>
  (input) =>
    calculateExecutionFlow(input, predicate)

export const executionMetricRunners: Record<string, MetricRunner> = {
  'executions-running': executionRunner('running'),
  'executions-failed': executionRunner('failed'),
  'execution-queue-wait': flowRunner('queue-wait'),
  'execution-outcomes': flowRunner('outcomes'),
  'execution-success-rate': flowRunner('success-rate'),
  'executions-per-issue': flowRunner('per-issue'),
  'executions-missing-report': flowRunner('missing-report'),
  ...fleetMetricRunners,
}
