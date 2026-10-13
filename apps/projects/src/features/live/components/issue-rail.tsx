import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { cn } from '@876/core/utils'

export function IssueRail({ scope }: { scope: ActiveDeliveryScope }) {
  const {
    issueTotal: total,
    issueCompleted: done,
    issueActive: active,
    issueBlocked: blocked,
  } = scope.progress
  if (scope.scope.kind !== 'milestone' || !total) return null
  return (
    <div className="space-y-2">
      <div
        role="progressbar"
        aria-label="Milestone issues"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} of ${total} issues complete`}
        className="flex gap-1"
      >
        {Array.from({ length: Math.min(total, 12) }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={cn(
              'h-2 min-w-0 flex-1 rounded-sm border',
              index < done
                ? 'bg-good border-good'
                : index < done + blocked
                  ? 'border-bad border-b-2'
                  : index < done + blocked + active
                    ? 'bg-info border-info motion-safe:animate-pulse'
                    : 'border-line'
            )}
          />
        ))}
      </div>
      <p className="text-fg-muted text-xs tabular-nums">
        {done} of {total} issues complete
        {total > 12 ? ` (+${total - 12} beyond rail)` : ''}
      </p>
    </div>
  )
}
