import type {
  ActiveDeliveryWork,
  ExecutionPresenceState,
} from '@876/projects/contracts'
import {
  executionChildren,
  isExecutionLive,
  workExecutions,
} from '../live/execution-liveness'
import { formatCompactRelativeTime } from '../live/relative-time'

export type HomePresence = ExecutionPresenceState

function activityTime(item: ActiveDeliveryWork): number {
  return item.presence?.lastActivityAt ?? item.latestActivity.at
}

export function resolveHomePresence(
  item: ActiveDeliveryWork,
  nowSeconds: number
): HomePresence {
  const presence = item.presence
  if (!presence) return 'offline'
  if (
    presence.state === 'live' &&
    (presence.expiresAt === null || presence.expiresAt < nowSeconds)
  ) {
    return 'stale'
  }
  return presence.state
}

export function isLiveHomeWork(
  item: ActiveDeliveryWork,
  nowSeconds: number
): boolean {
  return (
    item.run !== null &&
    resolveHomePresence(item, nowSeconds) === 'live' &&
    activeAgentCount(item, nowSeconds) > 0
  )
}

// A row whose live lease just lapsed stays visible with its known details
// while the gap is plausibly a missed renewal rather than real silence.
// Counts stay lease-truthful; only the row (degraded) is retained.
export const HOME_RECENT_GRACE_SECONDS = 5 * 60

export function isGraceVisible(
  item: ActiveDeliveryWork,
  nowSeconds: number
): boolean {
  const presence = item.presence
  return (
    item.run !== null &&
    presence?.state === 'live' &&
    presence.expiresAt !== null &&
    presence.expiresAt < nowSeconds &&
    nowSeconds - presence.expiresAt <= HOME_RECENT_GRACE_SECONDS
  )
}

export function liveHomeWork(
  items: ActiveDeliveryWork[],
  nowSeconds: number
): ActiveDeliveryWork[] {
  return items.filter(
    (item) =>
      isLiveHomeWork(item, nowSeconds) || isGraceVisible(item, nowSeconds)
  )
}

function liveWorkKey(item: ActiveDeliveryWork): string {
  return item.run?.id ?? item.issue.id
}

// Merge a fresh poll over the previous list, retaining rows the server
// dropped whose lease lapsed within the grace window. Prevents rows from
// vanishing and reappearing across a single missed lease renewal.
export function mergeLiveWork(
  previous: ActiveDeliveryWork[],
  next: ActiveDeliveryWork[],
  nowSeconds: number
): ActiveDeliveryWork[] {
  const seen = new Set(next.map(liveWorkKey))
  const retained = previous.filter(
    (item) => !seen.has(liveWorkKey(item)) && isGraceVisible(item, nowSeconds)
  )
  return [...next, ...retained]
}

const PRESENCE_ORDER: Record<HomePresence, number> = {
  live: 0,
  recent: 1,
  idle: 2,
  stale: 3,
  offline: 4,
}

export function sortHomeActiveWork(
  items: ActiveDeliveryWork[],
  nowSeconds: number
): ActiveDeliveryWork[] {
  return [...items].sort((a, b) => {
    const statusOrder =
      PRESENCE_ORDER[resolveHomePresence(a, nowSeconds)] -
      PRESENCE_ORDER[resolveHomePresence(b, nowSeconds)]
    return (
      statusOrder ||
      activityTime(b) - activityTime(a) ||
      a.issue.identifier.localeCompare(b.issue.identifier)
    )
  })
}

export function activeAgentCount(
  item: ActiveDeliveryWork,
  nowSeconds: number
): number {
  const ids = new Set(
    item.activeExecutions
      .filter((execution) => isExecutionLive(execution, nowSeconds))
      .map((execution) => execution.id)
  )
  if (item.orchestrator && isExecutionLive(item.orchestrator, nowSeconds)) {
    ids.add(item.orchestrator.id)
  }
  return ids.size
}

type HomeExecution = ActiveDeliveryWork['activeExecutions'][number]

// Only executions actually parented under the visible tree are subagents.
// Resumed replacement roots (parentExecutionId null, not the orchestrator)
// are history, never subagents. Parallel peers carry no parent links, so
// they group only when the run declares a multi-agent pattern.
export function subAgents(item: ActiveDeliveryWork): HomeExecution[] {
  return executionChildren(workExecutions(item))
}

// Deterministic execution order so lead selection never flaps when the
// server shuffles row order between polls: presence rank, then recency,
// then oldest start, then id as the final stable tiebreak.
export function stableExecutionOrder(
  executions: HomeExecution[]
): HomeExecution[] {
  return [...executions].sort(
    (a, b) =>
      PRESENCE_ORDER[a.presence?.state ?? 'offline'] -
        PRESENCE_ORDER[b.presence?.state ?? 'offline'] ||
      (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0) ||
      (a.startedAt ?? Number.MAX_SAFE_INTEGER) -
        (b.startedAt ?? Number.MAX_SAFE_INTEGER) ||
      a.id.localeCompare(b.id)
  )
}

export function relativeActivity(at: number, nowSeconds: number): string {
  return formatCompactRelativeTime(at, nowSeconds)
}
