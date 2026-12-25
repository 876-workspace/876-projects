import {
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  workHandoffSchema,
  type WorkHandoff,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  issuesDone,
  itemIssues,
  pullRequestKey,
  type WorkHandoffItemRow,
  type WorkHandoffRow,
} from './work-handoffs.repository.js'

function serializeKey(row: WorkHandoffRow, now: number): WorkHandoff['key'] {
  if (!row.keyHash || !row.keyLastFour || row.keyExpiresAt === null) return null
  const expiresAt = fromDbUnixSeconds(row.keyExpiresAt)
  const unrevoked = expiresAt <= now ? 'expired' : 'active'
  return {
    lastFour: row.keyLastFour,
    expiresAt,
    state: row.keyRevokedAt !== null ? 'revoked' : unrevoked,
  }
}

function serializeItem(
  item: WorkHandoffItemRow,
  merged: ReadonlySet<string>
): WorkHandoff['items'][number] {
  const issues = itemIssues(item)
  const issueKeys = issues.map(({ identifier }) => identifier)
  const shipped =
    issuesDone(issues) ||
    (item.pullRequestUrl !== null &&
      merged.has(pullRequestKey(item.pullRequestUrl)))
  return {
    position: item.position,
    briefId: item.briefId,
    briefKey: item.brief.key,
    title: item.brief.title,
    issueKey: issueKeys[0] ?? null,
    issueKeys,
    status: item.status as WorkHandoff['items'][number]['status'],
    executionId: item.executionId,
    message: item.message,
    messageAt: nullableFromDbUnixSeconds(item.messageAt),
    startedAt: nullableFromDbUnixSeconds(item.startedAt),
    finishedAt: nullableFromDbUnixSeconds(item.finishedAt),
    pullRequestUrl: item.pullRequestUrl,
    awaitingReview:
      item.status === 'finished' &&
      !!item.execution?.reports.length &&
      !shipped,
  }
}

/**
 * The public shape. It never holds the key or its hash. `merged` holds the keys
 * of the items' pull requests that are merged.
 */
export function serializeWorkHandoff(
  row: WorkHandoffRow,
  now: number = nowUnixSeconds(),
  merged: ReadonlySet<string> = new Set()
): WorkHandoff {
  const harness = externalWorkerHarnessSchema.parse(row.harnessKey)
  return workHandoffSchema.parse({
    object: 'projects.work-handoff',
    id: row.id,
    projectId: row.projectId,
    projectKey: row.project.key,
    planId: row.planId,
    title: row.title,
    harness,
    harnessName: EXTERNAL_WORKER_LABELS[harness],
    model: row.model || null,
    status: row.status,
    closeReason: row.closeReason,
    key: serializeKey(row, now),
    createdByUserId: row.createdByUserId,
    createdByExecutionId: row.createdByExecutionId,
    lastContactAt: nullableFromDbUnixSeconds(row.lastContactAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    closedAt: nullableFromDbUnixSeconds(row.closedAt),
    items: row.items.map((item) => serializeItem(item, merged)),
  })
}
