import type { Prisma } from '../../db/generated/prisma/client.js'
import * as repository from './issues.repository.js'

/**
 * Write surface for integrations (GitHub sync and import). Every call is
 * scoped by tenantId and records the integration actor. These writes bypass
 * the outbox on purpose: an inbound apply must not re-trigger outbound sync.
 */
export function retrieveIssueForIntegration(
  ...args: Parameters<typeof repository.retrieveForIntegration>
) {
  return repository.retrieveForIntegration(...args)
}

export function updateIssueForIntegration(
  ...args: Parameters<typeof repository.updateForIntegration>
) {
  return repository.updateForIntegration(...args)
}

export function listIssueLabelsForIntegration(
  ...args: Parameters<typeof repository.listLabelsForTenant>
) {
  return repository.listLabelsForTenant(...args)
}

export function attachIssueLabelForIntegration(
  ...args: Parameters<typeof repository.attachLabelForTenant>
) {
  return repository.attachLabelForTenant(...args)
}

export function detachIssueLabelForIntegration(
  ...args: Parameters<typeof repository.detachLabelForTenant>
) {
  return repository.detachLabelForTenant(...args)
}

export function listInternalIssueEventsSince(
  ...args: Parameters<typeof repository.listEventsSince>
) {
  return repository.listEventsSince(...args)
}

export function recordIntegrationIssueEvent(params: {
  tenantId: string
  issueId: string
  type: string
  fromValue?: string | null
  toValue?: string | null
  provenance: string
  createdAt: bigint
  metadata?: Prisma.InputJsonObject
}) {
  const { provenance, metadata, ...rest } = params
  return repository.createIntegrationEvent({
    ...rest,
    actorId: 'github',
    metadata: { ...metadata, provenance },
  })
}
