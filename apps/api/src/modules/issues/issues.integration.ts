import type { Prisma } from '../../db/generated/prisma/client.js'
import { issueLifecycle } from './issue-lifecycle.js'
import { resolveWorkflowStateByKey } from '../work-structure/index.js'
import * as labels from '../labels/index.js'
import * as repository from './issues.repository.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  upsertImportedDependency,
  upsertImportedRelation,
} from './issue-links.repository.js'

export async function importIssueRelation(
  tenantId: string,
  sourceIssueId: string,
  targetIssueId: string,
  type: 'relates-to' | 'duplicates'
) {
  const [source, target] =
    type === 'relates-to' && sourceIssueId > targetIssueId
      ? [targetIssueId, sourceIssueId]
      : [sourceIssueId, targetIssueId]
  return upsertImportedRelation({
    id: generateId('issueRelation'),
    tenantId,
    sourceIssueId: source!,
    targetIssueId: target!,
    type,
    directed: type !== 'relates-to',
    createdBy: null,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
}

/** A blocking link from an import: the predecessor blocks the successor. */
export async function importIssueDependency(
  tenantId: string,
  predecessorIssueId: string,
  successorIssueId: string
) {
  return upsertImportedDependency({
    id: generateId('issueDependency'),
    tenantId,
    predecessorIssueId,
    successorIssueId,
    createdBy: null,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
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

type IntegrationIssue = Pick<
  NonNullable<Awaited<ReturnType<typeof repository.retrieveForIntegration>>>,
  'id' | 'teamId' | 'status' | 'completedAt' | 'canceledAt'
> & { workflowState: { category: string } | null }

export async function updateIssueForIntegration(
  tenantId: string,
  current: IntegrationIssue,
  patch: Parameters<typeof repository.updateForIntegration>[2],
  mappedState?: { id: string; key: string; category: string }
) {
  if (!patch.status || current.status === patch.status)
    return repository.updateForIntegration(tenantId, current.id, patch)

  const state =
    mappedState ??
    (await resolveWorkflowStateByKey(tenantId, patch.status, current.teamId))
  if (!state || state.key !== patch.status)
    throw new Error('The workflow state could not be found.')
  return repository.updateForIntegration(tenantId, current.id, {
    ...patch,
    workflowStateId: state.id,
    ...issueLifecycle(state.category, patch.updatedAt, {
      category: current.workflowState?.category,
      completedAt: current.completedAt,
      canceledAt: current.canceledAt,
    }),
  })
}

export function listIssueLabelsForIntegration(
  ...args: Parameters<typeof repository.listLabelsForTenant>
) {
  return repository.listLabelsForTenant(...args)
}

/**
 * Attaches a Label under the label-group rule: another child of the same
 * group is replaced. Returns the Label ids that were removed.
 */
export async function attachIssueLabelForIntegration(
  tenantId: string,
  issueId: string,
  labelId: string
): Promise<{ removedLabelIds: string[] }> {
  const current = await repository.listLabelsForTenant(tenantId, issueId)
  const currentIds = current.map((row) => row.labelId)
  const collapsed = await labels.collapseGroupSelection(
    tenantId,
    [...currentIds.filter((id) => id !== labelId), labelId],
    undefined,
    currentIds
  )
  if (collapsed.error) throw new Error(collapsed.error.message)
  const kept = new Set(collapsed.data)
  const removedLabelIds = currentIds.filter(
    (id) => id !== labelId && !kept.has(id)
  )
  if (currentIds.includes(labelId)) return { removedLabelIds: [] }
  await repository.replaceLabelsForTenant(
    tenantId,
    issueId,
    removedLabelIds,
    labelId
  )
  return { removedLabelIds }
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
