import { cn } from '@/lib/utils'

export type TaskBlockCounts = {
  total: number
  completed: number
  inProgress: number
  blocked?: number
  failed?: number
}

export function taskBlockLabel(counts: TaskBlockCounts): string {
  const parts = [`${counts.completed}/${counts.total}`]
  if (counts.inProgress > 0) parts.push(`${counts.inProgress} active`)
  if ((counts.blocked ?? 0) > 0) parts.push(`${counts.blocked} blocked`)
  if ((counts.failed ?? 0) > 0) parts.push(`${counts.failed} failed`)
  return parts.join(' · ')
}

// One rectangular block per task so remaining work is countable at a glance.
// Hues match the established task mapping: done green, working light green
// with a pulse, blocked/failed amber, pending neutral.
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
  const blocks: string[] = []
  for (let index = 0; index < total; index++) {
    if (index < completed) blocks.push('bg-good')
    else if (index < completed + inProgress)
      blocks.push('bg-good-soft live-delivery-active-block')
    else if (index < completed + inProgress + troubled) blocks.push('bg-warn')
    else blocks.push('bg-surface-2')
  }
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-valuetext={`${completed} of ${total} tasks complete`}
      className="flex flex-nowrap gap-[3px]"
    >
      {blocks.map((className, index) => (
        <span
          // Blocks are positional with no stable identity beyond their index.
          key={`${className}-${index}`}
          aria-hidden
          className={cn(
            'h-1.5 min-w-0 flex-1 rounded-full transition-colors duration-300',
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
