import { cn } from '@876/core/utils'

export type TaskBlockCounts = {
  total: number
  completed: number
  inProgress: number
  blocked: number
  failed: number
}

export function taskBlockLabel(counts: TaskBlockCounts): string {
  const parts = [`${counts.completed}/${counts.total}`]
  if (counts.inProgress > 0) parts.push(`${counts.inProgress} active`)
  if (counts.blocked > 0) parts.push(`${counts.blocked} blocked`)
  if (counts.failed > 0) parts.push(`${counts.failed} failed`)
  return parts.join(' · ')
}

// One rectangular block per task so remaining work is countable at a glance.
// Hues match the established task mapping: done green, working light green
// with a pulse, blocked/failed amber, pending neutral.
export function TaskBlocks({ counts }: { counts: TaskBlockCounts }) {
  const { total } = counts
  if (total <= 0) return null
  const completed = Math.max(0, Math.min(counts.completed, total))
  const inProgress = Math.max(0, Math.min(counts.inProgress, total - completed))
  const troubled = Math.max(
    0,
    Math.min(counts.blocked + counts.failed, total - completed - inProgress)
  )
  const blocks: string[] = []
  for (let index = 0; index < total; index++) {
    if (index < completed) blocks.push('bg-good')
    else if (index < completed + inProgress)
      blocks.push(
        'bg-good-soft motion-safe:animate-pulse motion-reduce:animate-none'
      )
    else if (index < completed + inProgress + troubled) blocks.push('bg-warn')
    else blocks.push('bg-surface-2')
  }
  return (
    <div
      role="progressbar"
      aria-label="Implementation tasks"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-valuetext={`${completed} of ${total} tasks complete`}
      className="flex flex-wrap gap-[3px]"
    >
      {blocks.map((className, index) => (
        <span
          // Blocks are positional with no stable identity beyond their index.
          key={`${className}-${index}`}
          aria-hidden
          className={cn('h-1.5 min-w-2 flex-1 rounded-[1px]', className)}
        />
      ))}
    </div>
  )
}
