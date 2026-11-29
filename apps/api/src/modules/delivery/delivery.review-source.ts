import * as repository from './delivery.repository.js'

/**
 * Delivery facts the reviews module needs, exposed by id so reviews never
 * reach into the delivery data layer.
 */
export function retrieveExecutionForReview(tenantId: string, id: string) {
  return repository.retrieveExecution(tenantId, id)
}

export function retrieveBriefForReview(tenantId: string, id: string) {
  return repository.retrieveBrief(tenantId, id)
}

export function retrieveRunForReview(tenantId: string, id: string) {
  return repository.retrieveRun(tenantId, id)
}

export async function retrieveVerificationForReview(
  tenantId: string,
  id: string
) {
  return repository.retrieveCheck(tenantId, id)
}

/**
 * Ids of the Executions on a Run and/or using a model (model key or raw
 * identifier), for filtering findings.
 */
export function listExecutionIdsForFindings(
  tenantId: string,
  filter: { runId?: string; model?: string }
): Promise<string[]> {
  return repository.listExecutionIdsByRunAndModel(tenantId, filter)
}
