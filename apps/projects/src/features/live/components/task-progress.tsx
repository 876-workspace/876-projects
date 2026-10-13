import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { TaskBlocks, taskBlockLabel } from './task-blocks'

export function TaskProgress({ scope }: { scope: ActiveDeliveryScope }) {
  const counts = scope.progress.tasks
  if (!counts?.total) return null
  return (
    <section aria-label="Implementation tasks" className="mt-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1">
          <TaskBlocks counts={counts} />
        </div>
        <span className="text-fg-muted shrink-0 text-xs tabular-nums">
          {taskBlockLabel(counts)}
        </span>
      </div>
    </section>
  )
}
