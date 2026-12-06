import { aiMetricRunners } from './ai-metric-runners.js'
import {
  calculateExecutionFlow,
  type ExecutionFlowPredicate,
} from './execution-flow.repository.js'
import { fleetMetricRunners } from './fleet-metric-runners.js'
import { countExecutions } from './statistics.repository.js'
import type { MetricRunner } from './statistics.types.js'
import { countActiveAgentSessions } from '../agent-sessions/agent-session.service.js'

const flowRunner =
  (predicate: ExecutionFlowPredicate): MetricRunner =>
  (input) =>
    calculateExecutionFlow(input, predicate)

export const executionMetricRunners: Record<string, MetricRunner> = {
  'executions-running': async (input) => {
    const projectIds =
      input.scope.type === 'project'
        ? [input.scope.id].filter(
            (id) => !input.access || input.access.projectIds.includes(id)
          )
        : input.access?.projectIds
    const value =
      input.filters.status && input.filters.status !== 'running'
        ? 0
        : await countActiveAgentSessions({
            tenantId: input.tenantId,
            projectIds,
            createdByUserId:
              input.scope.type === 'user' ? input.scope.id : undefined,
            now: input.now,
          })
    return {
      value,
      series: null,
      breakdown: input.breakdown
        ? value
          ? [{ key: 'running', label: 'Running', value }]
          : []
        : null,
    }
  },
  'executions-failed': countExecutions,
  'execution-queue-wait': flowRunner('queue-wait'),
  'execution-outcomes': flowRunner('outcomes'),
  'execution-success-rate': flowRunner('success-rate'),
  'executions-per-issue': flowRunner('per-issue'),
  'executions-missing-report': flowRunner('missing-report'),
  ...aiMetricRunners,
  ...fleetMetricRunners,
}
