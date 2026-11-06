import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import type { ImportWorkItem } from './import.types.js'

export type CatchUpOutcome = 'updated' | 'unchanged' | 'conflict' | 'missing'

/**
 * Re-run of an already imported Linear issue. Only a record nobody edited in
 * 876 since the last import write (Issue.updatedAt <= link.lastSyncedAt) is
 * brought up to date; anything else is a conflict and is left untouched.
 */
export async function catchUpLinearIssue(
  tenantId: string,
  link: { id: string; workItemId: string; lastSyncedAt: bigint },
  item: ImportWorkItem,
  statusKey: string | null
): Promise<CatchUpOutcome> {
  const existing = await issues.retrieveIssueForIntegration(
    tenantId,
    link.workItemId
  )
  if (!existing) return 'missing'
  if (existing.updatedAt > link.lastSyncedAt) return 'conflict'
  const patch: Parameters<typeof issues.updateIssueForIntegration>[2] = {
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  }
  if (item.title && item.title !== existing.title) patch.title = item.title
  if (
    item.description !== undefined &&
    item.description !== null &&
    item.description !== existing.description
  ) {
    patch.description = item.description
    patch.descriptionProvenance = 'untrusted-external'
  }
  if (item.priority && item.priority !== existing.priority)
    patch.priority = item.priority
  if (
    item.estimate !== undefined &&
    item.estimate !== null &&
    item.estimate !== existing.estimate
  )
    patch.estimate = item.estimate
  if (item.dueDate !== undefined && item.dueDate !== null) {
    const due = toDbUnixSeconds(item.dueDate)
    if (due !== existing.dueDate) patch.dueDate = due
  }
  if (statusKey && statusKey !== existing.status) patch.status = statusKey
  if (Object.keys(patch).length === 1) return 'unchanged'
  await issues.updateIssueForIntegration(tenantId, existing.id, patch)
  await markLinearIssueSynced(tenantId, existing.id)
  return 'updated'
}

/** Records "now" as the last import write, so later local edits are detectable. */
export async function markLinearIssueSynced(
  tenantId: string,
  issueId: string
): Promise<void> {
  const issue = await issues.retrieveIssueForIntegration(tenantId, issueId)
  if (!issue) return
  await prisma.externalWorkItemLink.updateMany({
    where: { tenantId, workItemId: issueId, provider: 'linear', kind: 'issue' },
    data: { lastSyncedAt: issue.updatedAt },
  })
}
