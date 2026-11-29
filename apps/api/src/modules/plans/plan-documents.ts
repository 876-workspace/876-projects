import * as repository from './plan-documents.repository.js'

export function getPlanDocument(
  ...args: Parameters<typeof repository.getPlanDocument>
) {
  return repository.getPlanDocument(...args)
}

export function upsertPlanDocument(
  ...args: Parameters<typeof repository.upsertPlanDocument>
) {
  return repository.upsertPlanDocument(...args)
}
