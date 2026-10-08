import type { ActiveDeliveryWork } from '@876/projects/contracts'

export type HomePresence =
  | 'live'
  | 'recent'
  | 'queued'
  | 'blocked'
  | 'verifying'
  | 'waiting'
  | 'stale'

const LIVE_SECONDS = 30
const RECENT_SECONDS = 120
const STALE_SECONDS = 15 * 60

function activityTime(item: ActiveDeliveryWork): number {
  return Math.max(
    item.latestActivity.at,
    item.harnessSession?.lastSeenAt ?? 0,
    ...item.activeExecutions.map((execution) => execution.lastActivityAt),
    item.orchestrator?.lastActivityAt ?? 0
  )
}

export function resolveHomePresence(
  item: ActiveDeliveryWork,
  nowSeconds: number
): HomePresence {
  if (item.blocked || item.taskCounts.blocked > 0) return 'blocked'
  if (item.run?.status === 'verifying') return 'verifying'

  const active = [
    ...(item.orchestrator ? [item.orchestrator] : []),
    ...item.activeExecutions.filter(
      (execution) => execution.id !== item.orchestrator?.id
    ),
  ]
  if (active.length > 0 && active.every((execution) => execution.status === 'queued'))
    return 'queued'

  const age = Math.max(0, nowSeconds - activityTime(item))
  if (active.some((execution) => execution.status === 'running') && age <= LIVE_SECONDS)
    return 'live'
  if (age <= RECENT_SECONDS) return 'recent'
  if (age > STALE_SECONDS) return 'stale'
  return 'waiting'
}

const PRESENCE_ORDER: Record<HomePresence, number> = {
  live: 0,
  blocked: 1,
  verifying: 2,
  queued: 3,
  recent: 4,
  waiting: 5,
  stale: 6,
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

export function activeAgentCount(item: ActiveDeliveryWork): number {
  const orchestratorId = item.orchestrator?.id
  const runningIds = new Set(
    item.activeExecutions
      .filter((execution) => execution.status === 'running')
      .map((execution) => execution.id)
  )
  if (orchestratorId && item.orchestrator?.status === 'running')
    runningIds.add(orchestratorId)
  return runningIds.size
}

export function subAgents(item: ActiveDeliveryWork) {
  const orchestratorId = item.orchestrator?.id
  return item.activeExecutions.filter(
    (execution) => execution.id !== orchestratorId
  )
}

export function friendlyAgentName(
  modelKey: string | null,
  rawModelIdentifier: string | null,
  harnessKey: string | null,
  role: string
): string {
  const identity = modelKey ?? rawModelIdentifier ?? harnessKey
  if (identity) {
    const label = identity
      .split(/[-_]/)
      .filter(Boolean)
      .map((part) => (part.toLowerCase() === 'gpt' ? 'GPT' : `${part[0].toUpperCase()}${part.slice(1)}`))
      .join(' ')
    return label
  }
  return `${role[0].toUpperCase()}${role.slice(1)} worker`
}

export function relativeActivity(at: number, nowSeconds: number): string {
  const seconds = Math.max(0, nowSeconds - at)
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds / 3600)}h ago`
}
