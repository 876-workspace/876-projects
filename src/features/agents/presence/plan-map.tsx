import type { Run } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import { STATE_LABELS, WorkerRow } from './execution-list'
import { activityVerb, PlanStepItem } from './plan-step'
import { formatElapsed, rowStatus } from './row-status'
import type {
  PresenceAccessRequest,
  PresenceExecution,
  PresenceTodo,
} from './types'
import { useNewEvidence } from './use-new-evidence'

export function PlanMap({
  todos,
  workers,
  attempts,
  now,
  onSelect,
  accessRequests = [],
}: {
  todos: PresenceTodo[]
  workers: PresenceExecution[]
  attempts: NonNullable<Run['attempts']>
  now: number
  onSelect?: (id: string) => void
  /** Only genuinely pending requests; they mark a step "Needs you". */
  accessRequests?: PresenceAccessRequest[]
}) {
  const handoffs = useNewEvidence(
    workers
      .filter(
        (worker) =>
          worker.state === 'ended' && worker.report?.status === 'final'
      )
      .map((worker) => worker.id)
  )
  const linked = new Set(todos.flatMap((task) => task.workerIds ?? []))
  const unlinked = workers.filter((worker) => !linked.has(worker.id))
  return (
    <section aria-label="Plan map">
      <ol aria-label="Plan steps">
        {todos.map((task, taskIndex) => {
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
          const liveWorker = attached.find((worker) => worker.live)
          const active = task.status === 'in-progress'
          const idle = active && attached.length > 0 && !liveWorker
          const needsYou = accessRequests.some(
            (request) =>
              request.status === 'pending' &&
              (task.workerIds ?? []).includes(request.executionId)
          )
          const durations = attached
            .filter((worker) => worker.finishedAt != null)
            .map((worker) => worker.finishedAt! - worker.startedAt)
          const substeps =
            active && liveWorker && attached.length <= 1
              ? liveWorker.todos.length
                ? liveWorker.todos
                    .filter((todo) => todo.status !== 'skipped')
                    .slice(-4)
                    .map((todo) => ({
                      id: todo.id,
                      title: todo.title,
                      current: todo.status === 'in-progress',
                    }))
                : liveWorker.activity
                  ? [
                      {
                        id: 'activity',
                        title: liveWorker.activity.text,
                        current: true,
                      },
                    ]
                  : []
              : []
          const last = attached[attached.length - 1]
          const lastStatus = idle && last ? rowStatus(last, now) : null
          return (
            <PlanStepItem
              key={task.id}
              status={task.status}
              last={taskIndex === todos.length - 1}
              idle={idle}
              working={Boolean(liveWorker)}
              needsYou={needsYou}
              verb={activityVerb(liveWorker?.activity?.kind)}
              substeps={substeps}
              duration={
                durations.length ? formatElapsed(Math.max(...durations)) : null
              }
            >
              <p
                className={cn(
                  'text-sm leading-5 [overflow-wrap:anywhere]',
                  task.status === 'completed' || task.status === 'skipped'
                    ? 'text-fg-muted'
                    : 'text-fg',
                  task.status === 'in-progress' && 'font-medium'
                )}
              >
                {task.title}
              </p>
              {lastStatus ? (
                <p
                  data-testid="step-worker-status"
                  className="text-fg-muted mt-0.5 text-xs"
                >
                  Worker ended: {lastStatus.label}
                </p>
              ) : null}
              {attached.length ? (
                <div className="mt-3 grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2">
                  {[...groups.entries()].map(([key, group]) => (
                    <div key={key} className="min-w-0 space-y-4">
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
                            className={cn(
                              'min-w-0',
                              attempt &&
                                latest &&
                                attempt.number < latest &&
                                'opacity-60',
                              handoffs.has(worker.id) && 'live-delivery-handoff'
                            )}
                          >
                            {attempt ? (
                              <p className="text-fg-muted mb-1.5 text-xs">
                                attempt {attempt.number} ·{' '}
                                {worker.state === 'ended'
                                  ? (attempt.outcome ?? 'ended')
                                  : STATE_LABELS[worker.state].toLowerCase()}
                                {attempt.number === 1 &&
                                latest === 1 &&
                                attempt.outcome === 'completed'
                                  ? ' · first try'
                                  : ''}
                              </p>
                            ) : task.workerStates?.[worker.id] ? (
                              <p className="sr-only">
                                {task.workerStates[worker.id]}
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
            </PlanStepItem>
          )
        })}
      </ol>
      {unlinked.length ? (
        <div className="mt-5 grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2">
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
