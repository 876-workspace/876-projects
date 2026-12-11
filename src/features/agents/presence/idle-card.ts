import type { PresenceCardModel, PresenceExecution } from './types'

/** A parked, unassigned lead with no active worker is not a working Run. */
export function isIdleUnplannedCard(
  model: Pick<PresenceCardModel, 'terminal' | 'unplanned' | 'issueKey'>,
  lead: Pick<PresenceExecution, 'state' | 'queued'> | undefined,
  children: readonly Pick<PresenceExecution, 'state' | 'live' | 'queued'>[]
): boolean {
  return Boolean(
    !model.terminal &&
      model.unplanned &&
      !model.issueKey &&
      lead?.state === 'inactive' &&
      !lead.queued &&
      !children.some(
        (worker) => worker.queued || (worker.live && worker.state !== 'ended')
      )
  )
}
