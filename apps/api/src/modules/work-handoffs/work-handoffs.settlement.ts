import type { Prisma } from '../../db/generated/prisma/client.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { endHandoffExecutions } from '../delivery/delivery.execution-sweep.js'
import { releaseForExecutions } from '../issue-claims/index.js'
import * as agentRepository from './work-handoffs.agent-repository.js'
import * as repository from './work-handoffs.repository.js'
import { closeLockedHandoff } from './work-handoffs.service.js'

const log = getLogger('work-handoffs')
const BATCH = 100

type Signal = repository.HandoffSignal & {
  /** A session that has just joined a Brief. */
  executionId?: string
}

/**
 * Moves the items of open handoffs to what has really happened to their work:
 * Issues and pull requests decide, whatever the agent last reported, and a
 * Brief another worker takes over leaves the handoff. A handoff with nothing
 * open closes. Call it after the change is committed. Without a signal it looks
 * at every open handoff, which repairs those that missed an event.
 */
export async function settleHandoffs(
  signal: Signal = {}
): Promise<{ failed: number }> {
  const { executionId, ...filter } = signal
  if (executionId) {
    if (!filter.tenantId) return { failed: 0 }
    const briefId = await repository.findExecutionBriefId(
      filter.tenantId,
      executionId
    )
    if (!briefId) return { failed: 0 }
    filter.briefId = briefId
  }
  let failed = 0
  let after: string | null = null
  for (;;) {
    const rows: { id: string; tenantId: string }[] =
      await repository.listSettleableHandoffs(filter, after, BATCH)
    for (const { id, tenantId } of rows) {
      try {
        await repository.withTransaction((tx) =>
          settleHandoff(tx, tenantId, id, signal)
        )
      } catch (error) {
        failed += 1
        log.error({ handoffId: id, err: error }, 'handoff_settlement_failed')
      }
    }
    if (rows.length < BATCH) return { failed }
    after = rows.at(-1)!.id
  }
}

/** For callers whose own change is done: it never fails them. */
export async function settleHandoffsSafely(signal: Signal): Promise<void> {
  try {
    await settleHandoffs(signal)
  } catch (error) {
    log.warn({ err: error }, 'handoff_settlement_failed')
  }
}

type Verdict =
  { status: 'finished'; pullRequestUrl: string | null } | { status: 'released' }

async function judge(
  tx: Prisma.TransactionClient,
  row: repository.WorkHandoffRow,
  item: repository.WorkHandoffItemRow,
  signal: Signal
): Promise<Verdict | null> {
  const merged = await mergedPullRequest(tx, row.tenantId, item, signal)
  if (merged) return { status: 'finished', pullRequestUrl: merged }
  const issues = repository.itemIssues(item)
  if (repository.issuesDone(issues))
    return { status: 'finished', pullRequestUrl: item.pullRequestUrl }
  if (
    (await repository.otherWorkerStarted(
      tx,
      row.tenantId,
      row,
      item,
      signal.executionId
    )) ||
    repository.issuesCanceled(issues)
  )
    return { status: 'released' }
  return null
}

/** The item's own pull request, else one linked to its Brief, that is merged. */
async function mergedPullRequest(
  tx: Prisma.TransactionClient,
  tenantId: string,
  item: repository.WorkHandoffItemRow,
  { pullRequestUrl }: Signal
): Promise<string | null> {
  const urls = [
    ...(item.pullRequestUrl ? [item.pullRequestUrl] : []),
    ...(await repository.briefPullRequestUrls(tx, tenantId, item)),
  ]
  const merged = await repository.mergedPullRequestKeys(tenantId, urls, tx)
  // The merge being processed may not be stored on any record yet.
  if (pullRequestUrl) merged.add(repository.pullRequestKey(pullRequestUrl))
  return urls.find((url) => merged.has(repository.pullRequestKey(url))) ?? null
}

async function settleHandoff(
  tx: Prisma.TransactionClient,
  tenantId: string,
  handoffId: string,
  signal: Signal
): Promise<void> {
  const row = await repository.lockHandoff(tx, tenantId, handoffId)
  if (row?.status !== 'open') return
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const open = row.items.filter((item) =>
    repository.OPEN_ITEM_STATUSES.includes(item.status)
  )
  await repository.lockSessions(
    tx,
    tenantId,
    open.flatMap(({ executionId }) => executionId ?? [])
  )

  const ended = { finished: [] as string[], released: [] as string[] }
  let stillOpen = 0
  for (const item of open) {
    const verdict = await judge(tx, row, item, signal)
    if (!verdict) {
      stillOpen += 1
      continue
    }
    await agentRepository.updateItem(tx, tenantId, item.id, {
      ...verdict,
      ...(verdict.status === 'finished' ? { finishedAt: timestamp } : {}),
      updatedAt: timestamp,
    })
    if (item.executionId) ended[verdict.status].push(item.executionId)
  }
  // The items are written first: ending a session releases an open item of it.
  // TODO(guidance): the two session summaries below are placeholder wording.
  await endSessions(
    tx,
    tenantId,
    ended.finished,
    'The work was delivered',
    timestamp
  )
  await endSessions(
    tx,
    tenantId,
    ended.released,
    'The work was given back',
    timestamp
  )
  if (stillOpen) return

  const settled = (await repository.retrieveHandoff(tenantId, handoffId, tx))!
  await closeLockedHandoff(
    tx,
    settled,
    settled.items.some((item) => item.status === 'finished')
      ? 'finished'
      : 'closed',
    timestamp
  )
}

async function endSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[],
  detail: string,
  timestamp: bigint
): Promise<void> {
  if (!executionIds.length) return
  await endHandoffExecutions(tx, tenantId, timestamp, executionIds, detail)
  await releaseForExecutions(tx, tenantId, executionIds, 'ended', timestamp)
}
