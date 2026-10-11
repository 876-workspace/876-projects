import type { ActiveDeliveryScope } from '@876/projects/contracts'

export function homeLiveScopes(scopes: ActiveDeliveryScope[]) {
  const primary = scopes.filter(
    (scope) => scope.lifecycle?.state !== 'needs-attention'
  )
  const completed = primary.find(
    (scope) => scope.lifecycle?.state === 'completed-recently'
  )
  return [
    ...primary
      .filter((scope) => scope.lifecycle?.state !== 'completed-recently')
      .slice(0, 4),
    ...(completed ? [completed] : []),
  ]
}
