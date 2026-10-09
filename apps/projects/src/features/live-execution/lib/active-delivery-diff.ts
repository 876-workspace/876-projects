import type { ActiveDeliveryScope } from '@/types/active-delivery-stream'

export type IndexedActiveDeliveryScope = {
  scope: ActiveDeliveryScope
  fingerprint: string
}

export type ActiveDeliveryScopeDelta =
  | { type: 'upsert'; scope: ActiveDeliveryScope }
  | { type: 'remove'; key: string }

export function activeDeliveryScopeKey(
  scope: ActiveDeliveryScope['scope']
): `${ActiveDeliveryScope['scope']['kind']}:${string}` {
  return `${scope.kind}:${scope.id}`
}

function normalizePresenceAge(scope: ActiveDeliveryScope) {
  return {
    ...scope,
    currentWork: scope.currentWork.map((work) => ({
      ...work,
      presence: work.presence
        ? { ...work.presence, ageSeconds: 0 }
        : work.presence,
      orchestrator: work.orchestrator
        ? {
            ...work.orchestrator,
            presence: work.orchestrator.presence
              ? { ...work.orchestrator.presence, ageSeconds: 0 }
              : work.orchestrator.presence,
          }
        : null,
      activeExecutions: work.activeExecutions.map((execution) => ({
        ...execution,
        presence: execution.presence
          ? { ...execution.presence, ageSeconds: 0 }
          : execution.presence,
      })),
    })),
  }
}

export function indexActiveDeliveryScopes(
  scopes: ActiveDeliveryScope[]
): Map<string, IndexedActiveDeliveryScope> {
  return new Map(
    scopes.map((scope) => [
      activeDeliveryScopeKey(scope.scope),
      {
        scope,
        fingerprint: JSON.stringify(normalizePresenceAge(scope)),
      },
    ])
  )
}

export function diffActiveDeliveryScopes(
  previous: Map<string, IndexedActiveDeliveryScope>,
  scopes: ActiveDeliveryScope[]
): {
  next: Map<string, IndexedActiveDeliveryScope>
  deltas: ActiveDeliveryScopeDelta[]
} {
  const next = indexActiveDeliveryScopes(scopes)
  const deltas: ActiveDeliveryScopeDelta[] = []

  for (const [key, current] of next) {
    const prior = previous.get(key)
    if (!prior || prior.fingerprint !== current.fingerprint)
      deltas.push({ type: 'upsert', scope: current.scope })
  }

  for (const key of previous.keys())
    if (!next.has(key)) deltas.push({ type: 'remove', key })

  return { next, deltas }
}
