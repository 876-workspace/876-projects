import type { ActiveDeliveryScope } from '@876/projects/contracts'

export function homeLiveScopes(scopes: ActiveDeliveryScope[]) {
  const primary = scopes.filter((scope) =>
    ['live', 'verifying'].includes(scope.lifecycle?.state ?? '')
  )
  const order: Record<string, number> = {
    blocked: 0,
    'failed-recently': 1,
    verifying: 2,
    handoff: 3,
    waiting: 4,
    live: 5,
    paused: 6,
    'completed-recently': 7,
  }
  return [...primary]
    .sort(
      (a, b) =>
        (order[a.lifecycle?.state ?? 'waiting'] ?? 8) -
        (order[b.lifecycle?.state ?? 'waiting'] ?? 8)
    )
    .slice(0, 3)
}
