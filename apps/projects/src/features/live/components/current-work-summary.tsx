import type { ActiveDeliveryWork } from '@876/projects/contracts'
import { mostLiveExecution } from '../execution-liveness'

export function CurrentWorkSummary({ work }: { work: ActiveDeliveryWork }) {
  const liveExecution = mostLiveExecution(
    work.activeExecutions.filter(
      (execution) => execution.presence?.state === 'live'
    )
  )
  const currentBrief =
    (liveExecution?.briefId
      ? work.briefs.find((brief) => brief.id === liveExecution.briefId)
      : undefined) ??
    work.briefs.find((brief) => ['dispatched', 'ready'].includes(brief.status))
  const index = currentBrief
    ? work.briefs.findIndex((brief) => brief.id === currentBrief.id) + 1
    : null
  return (
    <div className="min-w-0 space-y-1 text-sm leading-5">
      <p className="text-fg break-words">
        <span className="text-fg-muted">{work.issue.identifier}</span>{' '}
        {work.issue.title}
      </p>
      <p className="text-fg-muted break-words">
        {currentBrief
          ? `Brief ${index} of ${work.briefs.length}, ${currentBrief.title}`
          : work.currentStep
            ? `Step ${work.stepProgress?.currentIndex ?? '—'} of ${work.stepProgress?.total ?? '—'}, ${work.currentStep.title}`
            : work.run
              ? `${work.run.executionPattern ?? 'Direct'} run ${work.run.number}, ${work.run.status}`
              : work.issue.status}
      </p>
    </div>
  )
}
