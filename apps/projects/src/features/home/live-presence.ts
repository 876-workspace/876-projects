import type {
  ActiveDeliveryWork,
  ExecutionPresenceState,
} from '@876/projects/contracts'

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

function isLiveExecution(
  execution: NonNullable<ActiveDeliveryWork['orchestrator']>,
  nowSeconds: number
): boolean {
  return (
    execution.status === 'running' &&
    execution.presence?.state === 'live' &&
    execution.presence.expiresAt !== null &&
    execution.presence.expiresAt >= nowSeconds
  )
}

export function activeAgentCount(
  item: ActiveDeliveryWork,
  nowSeconds: number
): number {
  const ids = new Set(
    item.activeExecutions
      .filter((execution) => isLiveExecution(execution, nowSeconds))
      .map((execution) => execution.id)
  )
  if (item.orchestrator && isLiveExecution(item.orchestrator, nowSeconds)) {
    ids.add(item.orchestrator.id)
  }
  return ids.size
}

export function executionTopologyLabel(
  item: ActiveDeliveryWork,
  nowSeconds: number
): string {
  const pattern = item.run?.executionPattern
  const phase =
    item.currentStep && item.stepProgress && item.stepProgress.total > 1
      ? ` · Phase ${item.stepProgress.currentIndex} of ${item.stepProgress.total} · ${item.currentStep.title}`
      : ''
  if (pattern === 'direct')
    return `Direct · Run #${item.run?.number ?? 1}${phase}`
  if (pattern === 'orchestrated') return `Orchestrated${phase}`
  if (pattern === 'parallel') {
    const count = activeAgentCount(item, nowSeconds)
    return `Parallel · ${count} ${count === 1 ? 'worker' : 'workers'}${phase}`
  }
  return item.run
    ? `Run #${item.run.number} · ${item.run.status}${phase}`
    : 'Run'
}

export function subAgents(item: ActiveDeliveryWork) {
  const orchestratorId = item.orchestrator?.id
  return item.activeExecutions.filter(
    (execution) => execution.id !== orchestratorId
  )
}

export function visibleSubAgents(
  item: ActiveDeliveryWork,
  limit = 3
): { agents: ReturnType<typeof subAgents>; remaining: number } {
  const agents = subAgents(item)
  return {
    agents: agents.slice(0, Math.max(0, limit)),
    remaining: Math.max(0, agents.length - Math.max(0, limit)),
  }
}

export function relativeActivity(at: number, nowSeconds: number): string {
  const seconds = Math.max(0, nowSeconds - at)
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds / 3600)}h ago`
}
