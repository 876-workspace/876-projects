import type { BriefKind } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { isCompletedRunStatus } from './delivery.lifecycle.js'

export const briefCapabilities: Partial<Record<BriefKind, string>> = {
  research: 'researcher',
  implementation: 'implementer',
  review: 'reviewer',
  verification: 'verifier',
}

export function completedRunBriefLaunchError(
  brief: { status: string; phaseId?: string | null },
  run: { id: string; status: string; planId?: string | null }
) {
  if (
    brief.status !== 'ready' ||
    !isCompletedRunStatus(run.status) ||
    (!run.planId && !brief.phaseId)
  )
    return null
  return getError('projects/run-immutable', {
    message: `Run ${run.id} is completed. Reopen it with eight76 plans import <folder> after adding or changing a Brief, then retry the launch.`,
  })
}
