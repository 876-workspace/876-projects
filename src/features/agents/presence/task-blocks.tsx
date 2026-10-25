import { cn } from '@/lib/utils'

export type TaskBlockCounts = {
  total: number
  completed: number
  inProgress: number
  blocked?: number
  failed?: number
}

export function taskBlockLabel(counts: TaskBlockCounts): string {
  // The pulsing segment already shows what is active.
  const parts = [`${counts.completed} of ${counts.total}`]
  if ((counts.blocked ?? 0) > 0) parts.push(`${counts.blocked} blocked`)
  if ((counts.failed ?? 0) > 0) parts.push(`${counts.failed} failed`)
  return parts.join(' · ')
}

// One thin continuous track: done is solid, the active step breathes in the
// same hue, trouble is amber. Proportional, so 3 or 300 steps read the same.
export function TaskBlocks({
  counts,
  label = 'Implementation tasks',
}: {
  counts: TaskBlockCounts
  label?: string
}) {
  const { total } = counts
  if (total <= 0) return null
  const completed = Math.max(0, Math.min(counts.completed, total))
  const inProgress = Math.max(0, Math.min(counts.inProgress, total - completed))
  const troubled = Math.max(
    0,
    Math.min(
      (counts.blocked ?? 0) + (counts.failed ?? 0),
      total - completed - inProgress
    )
  )
  const segments = [
    { count: completed, className: 'bg-good' },
    { count: inProgress, className: 'bg-good live-delivery-active-block' },
    { count: troubled, className: 'bg-warn' },
  ]
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-valuetext={`${completed} of ${total} tasks complete`}
      className="bg-line/60 relative flex h-1.5 overflow-hidden rounded-full"
      data-density={total >= 25 ? 'continuous' : 'steps'}
    >
      {segments.filter((segment) => segment.count > 0).map(({ count, className }, index) => (
        <span
          key={index}
          aria-hidden
          style={{ width: `${count / total * 100}%` }}
          className={cn(
            'h-full shrink-0 transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none',
            className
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
  className,
}: {
  counts: TaskBlockCounts
  label?: string
  className?: string
}) {
  if (counts.total <= 0) return null
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <div className="min-w-0 flex-1">
        <TaskBlocks counts={counts} label={label} />
      </div>
      <span className="text-fg-muted shrink-0 text-xs tabular-nums">
        {taskBlockLabel(counts)}
      </span>
    </div>
  )
}
