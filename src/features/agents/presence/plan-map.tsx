import type { Run } from '@876/projects/contracts'
import { WorkerRow } from './execution-list'
import type { PresenceExecution, PresenceTodo } from './types'

export function PlanMap({
  todos,
  workers,
  attempts,
  now,
  onSelect,
}: {
  todos: PresenceTodo[]
  workers: PresenceExecution[]
  attempts: NonNullable<Run['attempts']>
  now: number
  onSelect?: (id: string) => void
}) {
  const linked = new Set(todos.flatMap((task) => task.workerIds ?? []))
  const unlinked = workers.filter((worker) => !linked.has(worker.id))
  return (
    <section aria-label="Plan map">
      <ol className="border-line space-y-4 border-s ps-4">
        {todos.map((task) => {
          const attached = (task.workerIds ?? []).flatMap((id) => {
            const worker = workers.find((entry) => entry.id === id)
            return worker ? [worker] : []
          })
          const groups = new Map<string, PresenceExecution[]>()
          for (const worker of attached) {
            const attempt = attempts.find(
              (entry) => entry.executionId === worker.id
            )
            const key = attempt?.issueId ?? worker.id
            groups.set(key, [...(groups.get(key) ?? []), worker])
          }
          return (
            <li key={task.id} className="relative min-w-0">
              <span
                aria-hidden
                className="bg-line absolute -start-[21px] top-1.5 size-2.5 rounded-full"
              />
              <p className="text-fg text-sm font-medium">
                {task.title}{' '}
                <span className="text-fg-muted text-xs font-normal">
                  · {task.status.replace('-', ' ')}
                </span>
              </p>
              {attached.length ? (
                <div className="mt-2 grid gap-2 @min-[40rem]:grid-cols-2">
                  {[...groups.entries()].map(([key, group]) => (
                    <div key={key} className="space-y-2">
                      {group.map((worker) => {
                        const attempt = attempts.find(
                          (entry) => entry.executionId === worker.id
                        )
                        const latest =
                          attempt &&
                          Math.max(
                            ...attempts
                              .filter(
                                (entry) => entry.issueId === attempt.issueId
                              )
                              .map((entry) => entry.number)
                          )
                        return (
                          <div
                            key={worker.id}
                            className={
                              attempt && latest && attempt.number < latest
                                ? 'opacity-60'
                                : undefined
                            }
                          >
                            {attempt ? (
                              <p className="text-fg-muted mb-1 text-xs">
                                attempt {attempt.number} ·{' '}
                                {worker.live
                                  ? 'live'
                                  : (attempt.outcome ?? 'ended')}
                              </p>
                            ) : null}
                            <WorkerRow
                              as="div"
                              execution={worker}
                              depth={0}
                              now={now}
                              onSelect={onSelect}
                            />
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {unlinked.length ? (
        <div className="mt-4 grid gap-2 @min-[40rem]:grid-cols-2">
          {unlinked.map((worker) => (
            <WorkerRow
              key={worker.id}
              as="div"
              execution={worker}
              depth={0}
              now={now}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}
