import type { ActiveDeliveryScope } from '@876/projects/contracts'

export function nowLine(scope: ActiveDeliveryScope) {
  const current = scope.progress.current?.[0]
  if (current) return current.title
  const state = scope.lifecycle?.state
  if (state === 'verifying') return 'Verifying'
  if (state === 'waiting') return 'Waiting'
  if (state === 'handoff') return 'Handing off'
  if (state === 'blocked') return 'Blocked'
  if (state === 'paused') return 'Paused'
  if (state === 'completed-recently') return 'Completed'
  if (state === 'failed-recently') return 'Failed'
  return (
    scope.currentWork[0]?.currentStep?.title ??
    scope.recentEvents?.[0]?.summary ??
    'Working'
  )
}
