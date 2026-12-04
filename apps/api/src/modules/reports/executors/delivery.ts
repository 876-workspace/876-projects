import { requiredEquality } from '@876/projects/reports'

import { getError } from '../../../http/errors.js'
import { loadDeliveryMetrics } from '../delivery-report.service.js'
import {
  done,
  windowOfReport,
  type ReportCells,
  type ReportExecutor,
} from './types.js'

const FIGURES = [
  ['deploymentFrequency', 'deployment-frequency'],
  ['leadTimeSeconds', 'lead-time'],
  ['changeFailureRate', 'change-failure-rate'],
  ['timeToRestoreSeconds', 'time-to-restore'],
] as const

export const deliveryExecutor: ReportExecutor = async (context) => {
  const unit = requiredEquality(context.query.filters, 'release-unit')
  if (context.query.filters && typeof unit !== 'string')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'filters',
        description: 'Filter by one release unit with the eq operator.',
      }),
    }
  const result = await loadDeliveryMetrics(context.tenantId, {
    ...windowOfReport(context),
    projectId: context.scope.type === 'project' ? context.scope.id : undefined,
    unit: typeof unit === 'string' ? unit : undefined,
    readableProjectIds: context.access
      ? [...context.access.projectIds]
      : undefined,
  })
  if (result.error !== null) return result
  const metrics = result.data

  const figures: ReportCells = {}
  for (const [field, key] of FIGURES) {
    figures[key] = metrics[field].value
    figures[`${key}-samples`] = metrics[field].sampleSize
  }
  return done({
    rows: metrics.weeklySeries.map((point) => ({
      'week-start': point.weekStart,
      deployments: point.deployments,
      failures: point.failures,
      'release-unit': typeof unit === 'string' ? unit : null,
    })),
    warnings: FIGURES.flatMap(([field, key]) => {
      const { reason } = metrics[field]
      return reason
        ? [{ code: 'reports/insufficient-data', column: key, message: reason }]
        : []
    }),
    totals: () => figures,
  })
}
