import type { ActiveDeliveryWork } from '@876/projects/contracts'

export function CurrentWorkSummary({ work }: { work: ActiveDeliveryWork }) {
  const currentBrief =
    work.briefs.find((brief) =>
      work.activeExecutions.some(
        (execution) =>
          execution.briefId === brief.id && execution.status === 'running'
      )
    ) ??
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
