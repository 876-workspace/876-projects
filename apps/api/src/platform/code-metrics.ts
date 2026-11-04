import { getLogger } from './logger.js'

const log = getLogger('code-metrics')

export type CodeMetric =
  | 'webhook.failed'
  | 'reference.unresolved'
  | 'automation.applied'
  | 'automation.skipped'
  | 'automation.failed'
  | 'reconcile.repaired'
  | 'rate-limit.pressure'

/**
 * Structured counter line for log-based metrics. Only the metric name, the
 * tenant and short machine codes are accepted: never provider text or secrets.
 */
export function countCodeMetric(
  metric: CodeMetric,
  fields: {
    tenantId?: string
    count?: number
    code?: string
    event?: string
  } = {}
) {
  log.info({
    msg: 'code.metric',
    metric,
    count: fields.count ?? 1,
    tenantId: fields.tenantId,
    code: fields.code?.slice(0, 80),
    event: fields.event?.slice(0, 40),
  })
}
