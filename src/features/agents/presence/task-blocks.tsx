import { cn } from '@/lib/utils'

export type TaskBlockCounts = {
  total: number
  completed: number
  inProgress: number
  blocked?: number
  failed?: number
}

export function taskBlockLabel(counts: TaskBlockCounts): string {
  // The moving segment already shows what is active.
  const parts = [`${counts.completed} of ${counts.total}`]
  if ((counts.blocked ?? 0) > 0) parts.push(`${counts.blocked} blocked`)
  if ((counts.failed ?? 0) > 0) parts.push(`${counts.failed} failed`)
  return parts.join(' · ')
}

// Completed work is solid, the active step a tint with a moving light, trouble amber.
export function TaskBlocks({
  counts,
  label = 'Implementation tasks',
  live = true,
}: {
  counts: TaskBlockCounts
  label?: string
  /** A light moves along the active step only while the agent works. */
  live?: boolean
}) {
  const { total } = counts
  if (total <= 0) return null
  const completed = Math.max(0, Math.min(counts.completed, total))
  const inProgress = Math.max(
    0,
    Math.min(counts.inProgress, 1, total - completed)
  )
  const troubled = Math.max(
    0,
    Math.min(
      (counts.blocked ?? 0) + (counts.failed ?? 0),
      total - completed - inProgress
    )
  )
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-valuetext={`${completed} of ${total} tasks complete`}
      className="relative flex h-1.5 gap-0.5"
      data-density="steps"
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={cn(
            'h-full min-w-0 flex-1 rounded-full transition-colors duration-500 motion-reduce:transition-none',
            index < completed
              ? 'bg-good'
              : index < completed + inProgress
                ? cn('bg-good/40', live && 'live-delivery-active-block')
                : index < completed + inProgress + troubled
                  ? 'bg-warn'
                  : 'bg-line/60'
          )}
        />
      ))}
    </div>
  )
}

/** Bar plus a "done/total" label; the shared progress treatment. */
export function TaskProgress({
  counts,
  label,
  live,
  className,
}: {
  counts: TaskBlockCounts
  label?: string
  live?: boolean
  className?: string
}) {
  if (counts.total <= 0) return null
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <div className="min-w-0 flex-1">
        <TaskBlocks counts={counts} label={label} live={live} />
      </div>
      <span className="text-fg-muted shrink-0 text-xs tabular-nums">
        {taskBlockLabel(counts)}
      </span>
    </div>
  )
}
