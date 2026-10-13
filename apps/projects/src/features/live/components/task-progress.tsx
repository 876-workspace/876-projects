import Link from 'next/link'
import type { ActiveDeliveryScope } from '@876/projects/contracts'

const glyphs: Record<string, string> = {
  'in-progress': '◉',
  pending: '○',
  completed: '✓',
  blocked: '■',
  failed: '×',
  canceled: '—',
  skipped: '—',
}

export function TaskProgress({
  scope,
  expanded,
}: {
  scope: ActiveDeliveryScope
  expanded: boolean
}) {
  const counts = scope.progress.tasks
  if (!counts?.total) return null
  const tasks = [
    ...(scope.progress.current ?? []),
    ...(scope.progress.upcoming ?? []),
    ...(scope.progress.recent ?? []),
  ].slice(0, 4)
  const run = scope.currentWork[0]?.run
  const segments = [
    { count: counts.completed, className: 'bg-good' },
    { count: counts.inProgress, className: 'bg-info' },
    { count: counts.blocked + counts.failed, className: 'bg-warn' },
    {
      count: Math.max(
        0,
        counts.total -
          counts.completed -
          counts.inProgress -
          counts.blocked -
          counts.failed
      ),
      className: 'bg-surface-2',
    },
  ]
  return (
    <section aria-label="Implementation tasks" className="mt-3">
      <p className="text-fg-muted text-xs">
        {counts.completed} of {counts.total} tasks complete
      </p>
      <div
        role="progressbar"
        aria-label="Implementation tasks"
        aria-valuemin={0}
        aria-valuemax={counts.total}
        aria-valuenow={counts.completed}
        aria-valuetext={`${counts.completed} of ${counts.total} tasks complete`}
        className="mt-2 flex h-1.5 overflow-hidden rounded-full"
      >
        {segments
          .filter((segment) => segment.count > 0)
          .map((segment) => (
            <span
              key={segment.className}
              className={segment.className}
              style={{ flexGrow: segment.count }}
            />
          ))}
      </div>
      {expanded ? (
        <>
          <ul className="mt-3 space-y-2">
            {tasks.map((task) => (
              <li key={task.id} className="flex min-w-0 gap-2 text-xs">
                <span aria-hidden>{glyphs[task.status]}</span>
                <span className="min-w-0 break-words">
                  {task.title}
                  <span className="text-fg-muted">
                    {' '}
                    · {task.status.replaceAll('-', ' ')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {run ? (
            <Link
              href={`/delivery/runs/${run.id}`}
              className="text-fg-muted flex min-h-11 items-center text-xs"
            >
              View all tasks →
            </Link>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
