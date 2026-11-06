import * as repository from './comments.repository.js'

/** Comment write surface for integrations; every call is scoped by tenantId. */
export function createIntegrationComment(
  params: Parameters<typeof repository.create>[0]
) {
  return repository.create(params)
}

export function updateIntegrationCommentBody(
  ...args: Parameters<typeof repository.updateBodyForTenant>
) {
  return repository.updateBodyForTenant(...args)
}

export function markIntegrationCommentDeleted(
  ...args: Parameters<typeof repository.markDeletedForTenant>
) {
  return repository.markDeletedForTenant(...args)
}

export function findUnlinkedOutboundSource(
  ...args: Parameters<typeof repository.findUnlinkedOutboundSource>
) {
  return repository.findUnlinkedOutboundSource(...args)
}

export function createImportedCommentWithLink(
  params: Parameters<typeof repository.createWithExternalLink>[0]
) {
  return repository.createWithExternalLink(params)
}

export function createImportedAttributedComment(
  params: Parameters<typeof repository.createWithImportAttribution>[0]
) {
  return repository.createWithImportAttribution(params)
}
