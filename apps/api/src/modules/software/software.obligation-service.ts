import {
  softwareReconcileInputSchema,
  softwareReconcileResultSchema,
  type SoftwareReconcileInput,
} from '@876/projects/contracts'
import { resolveEnabledTenant, retrieveRun } from '../delivery/index.js'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { reconcile } from './software.reconcile.js'
import * as repository from './software.obligation-repository.js'

async function execute(
  row: NonNullable<Awaited<ReturnType<typeof repository.claim>>>
) {
  try {
    const input = softwareReconcileInputSchema.parse(row.payload)
    const result = await reconcile(row.organizationId, row.projectId, input)
    const response = result.data
      ? {
          data: softwareReconcileResultSchema.parse({
            ...result.data,
          }),
          error: null,
        }
      : result
    const retryable =
      result.error?.code === 'projects/identity-unavailable' ||
      result.error?.code === 'projects/internal-error'
    await repository.settle(
      row.id,
      row.attempts,
      response.error
        ? {
            status: retryable ? 'pending' : 'rejected',
            errorCode: response.error.code,
          }
        : { status: 'fulfilled', result: response.data }
    )
    return response
  } catch (error) {
    await repository.settle(row.id, row.attempts, {
      status: 'pending',
      errorCode: 'projects/internal-error',
    })
    getLogger('reconciliation').error(
      { obligationId: row.id, error },
      'reconciliation_attempt_failed'
    )
    return { data: null, error: getError('projects/reconciliation-pending') }
  }
}
export async function reconcileDurably(
  organizationId: string,
  projectId: string,
  input: SoftwareReconcileInput
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await retrieveRun(organizationId, input.runId)
  if (run.error) return run
  if (run.data.projectId !== projectId)
    return { data: null, error: getError('projects/run-not-found') }
  const row = await repository.enqueue(
    tenant.data.id,
    organizationId,
    projectId,
    input
  )
  if (!row)
    return {
      data: null,
      error: getError('projects/software-reconciliation-conflict'),
    }
  const claimed = await repository.claim(row.id)
  if (claimed) return execute(claimed)
  if (row.status === 'fulfilled')
    return {
      data: softwareReconcileResultSchema.parse(row.result),
      error: null,
    }
  if (row.status === 'rejected')
    return {
      data: null,
      error: getError('projects/software-reconciliation-conflict', {
        details: {
          obligationId: row.id,
          remediation:
            'Correct the rejected request and submit a new sourceRef.',
        },
      }),
    }
  return {
    data: null,
    error: getError('projects/reconciliation-pending', {
      details: { obligationId: row.id },
    }),
  }
}
export async function listObligations(organizationId: string, runId: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  return repository.list(tenant.data.id, runId)
}
export async function drainObligations(limit = 25) {
  let processed = 0
  for (; processed < limit; processed++) {
    const row = await repository.claim()
    if (!row) break
    await execute(row)
  }
  return { processed }
}
