import { z } from 'zod'
import { getError } from '../../http/errors.js'
import { resolveEnabledTenant, retrieveRun } from './delivery.service.js'
import * as repository from './delivery.historical-repository.js'

export const historicalReconciliationSchema = z
  .object({
    reconciliationBasis: z.enum(['legacy-import', 'pre-policy-interruption']),
    sourceEvidence: z.array(z.url()).min(1).max(20),
    missingEvidence: z
      .array(
        z.enum([
          'plan',
          'report',
          'verification',
          'documentation',
          'reconciliation',
        ])
      )
      .min(1)
      .max(5),
    summary: z.string().min(20).max(2000),
  })
  .strict()

// Fixed pre-policy boundary. It cannot be widened through a request or environment flag.
export const HISTORICAL_RUN_CUTOFF = 1790812800

export async function reconcileHistoricalRun(
  organizationId: string,
  runId: string,
  body: z.infer<typeof historicalReconciliationSchema>,
  actorId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const run = await retrieveRun(organizationId, runId)
  if (run.error) return run.error
  if (
    run.data.createdAt >= HISTORICAL_RUN_CUTOFF ||
    run.data.trackingPolicySnapshot?.version === 2 ||
    ['completed', 'failed', 'canceled'].includes(run.data.status)
  )
    return getError('projects/historical-reconciliation-ineligible')
  const reconciled = await repository.finalizeHistoricalRun(
    tenant.data.id,
    runId,
    body,
    actorId,
    HISTORICAL_RUN_CUTOFF
  )
  if (!reconciled)
    return getError('projects/historical-reconciliation-ineligible')
  return retrieveRun(organizationId, runId)
}
