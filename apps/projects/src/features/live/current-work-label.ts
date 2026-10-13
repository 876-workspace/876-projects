import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { formatDeliveryEventLabel } from '@/features/delivery/lib/event-display'

// Primary collapsed-card copy: what the agent is working on. Resolves from
// the richest work signal to the most generic. A recent machine event is
// only a last-resort signal, and it always passes through the event
// presentation layer — raw summaries never become primary copy.
export function currentWorkLabel(scope: ActiveDeliveryScope) {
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
  const step = scope.currentWork[0]?.currentStep?.title
  if (step) return step
  const event = scope.recentEvents?.[0]
  if (event) return formatDeliveryEventLabel(event.type)
  return 'Working'
}
