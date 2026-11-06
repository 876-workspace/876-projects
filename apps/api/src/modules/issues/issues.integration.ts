import type { Prisma } from '../../db/generated/prisma/client.js'
import * as repository from './issues.repository.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { upsertImportedRelation } from './issue-links.repository.js'

export async function importIssueRelation(
  tenantId: string,
  sourceIssueId: string,
  targetIssueId: string,
  type: 'blocks' | 'relates-to' | 'duplicates'
) {
  const [source, target] = type === 'relates-to' && sourceIssueId > targetIssueId
    ? [targetIssueId, sourceIssueId] : [sourceIssueId, targetIssueId]
  return upsertImportedRelation({
    id: generateId('issueRelation'), tenantId, sourceIssueId: source!,
    targetIssueId: target!, type, directed: type !== 'relates-to',
    createdBy: null, createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
}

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
