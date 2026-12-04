import { countOpenGoals } from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'

export const goalMetricRunners: Record<string, MetricRunner> = {
  'goals-open': (input) => countOpenGoals(input),
}
