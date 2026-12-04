import { executionMetricRunners } from './execution-metric-runners.js'
import { goalMetricRunners } from './goal-metric-runners.js'
import { issueMetricRunners } from './issue-metric-runners.js'
import { projectMetricRunners } from './project-metric-runners.js'
import type { MetricRunner } from './statistics.types.js'

/** One calculation per registered metric key. */
export const metricRunners: Record<string, MetricRunner> = {
  ...issueMetricRunners,
  ...projectMetricRunners,
  ...goalMetricRunners,
  ...executionMetricRunners,
}
