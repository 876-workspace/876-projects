import type { PresenceCardModel, PresenceExecution } from './types'

/**
 * A live process heartbeat is not evidence of work. For an unassigned card,
 * keep the lead idle unless it is queued, needs attention, or carries current
 * work evidence. Child activity continues to keep the card active.
 */
export function isIdleUnplannedCard(
  model: Pick<PresenceCardModel, 'terminal' | 'unplanned' | 'issueKey' | 'stage'>,
  lead: (Pick<PresenceExecution, 'state' | 'queued'> &
    Partial<Pick<PresenceExecution, 'assignment' | 'taskCounts' | 'runtimeSummary'>>) | undefined,
  children: readonly Pick<PresenceExecution, 'state' | 'live' | 'queued'>[]
): boolean {
  if (
    model.terminal || !model.unplanned || model.issueKey || !lead ||
    model.stage === 'waiting' || model.stage === 'blocked' ||
    lead.queued || lead.state === 'ended' || lead.state === 'lost'
  ) return false
  if (children.some((worker) => worker.queued || (worker.live && worker.state !== 'ended')))
    return false
  return !(
    lead.assignment?.brief || lead.assignment?.task ||
    lead.taskCounts?.inProgress || lead.runtimeSummary?.currentTool
  )
}
