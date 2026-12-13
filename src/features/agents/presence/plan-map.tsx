import type { Run } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import {
  EarlierAgents,
  EndedRows,
  splitEnded,
  WorkerRow,
} from './execution-list'
import { activityVerb, PlanStepItem } from './plan-step'
import { formatElapsed, groupRows, rowStatus } from './row-status'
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
  // Live, then needs attention, then done; quiet and replaced rows collapse
  // into one disclosure below the plan. Order is stable within a group.
  const grouped = groupRows(workers, now)
  const shown = [...grouped.live, ...grouped.attention, ...grouped.done]
  const rank = new Map(shown.map((worker, index) => [worker.id, index]))
  const byRank = (list: PresenceExecution[]) =>
    list
      .filter((worker) => rank.has(worker.id))
      .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
  // A step lists the workers it started; a relaunch of one of them, linked
  // through `supersededBy`, is on that step too.
  const byId = new Map(workers.map((worker) => [worker.id, worker]))
  const headOf = (worker: PresenceExecution) => {
    const seen = new Set<string>()
    let current = worker
    while (
      current.supersededBy &&
      byId.has(current.supersededBy) &&
      !seen.has(current.id)
    ) {
      seen.add(current.id)
      current = byId.get(current.supersededBy)!
    }
    return current
  }
  const stepWorkers = (task: PresenceTodo) => {
    const direct = (task.workerIds ?? []).flatMap((id) => {
      const worker = byId.get(id)
      return worker ? [worker] : []
    })
    return [...new Set([...direct, ...direct.map(headOf)])]
  }
  const linked = new Set(
    todos.flatMap((task) => stepWorkers(task).map((worker) => worker.id))
  )
  // Workers on no step keep to live work; ended ones sit behind "Show ended".
  // Workers on a step stay with it as that step's history.
  const { active: unlinked, ended: unlinkedEnded } = splitEnded(
    byRank(workers.filter((worker) => !linked.has(worker.id))),
    grouped.statuses
  )
  return (
    <section aria-label="Plan map">
      <ol aria-label="Plan steps">
        {todos.map((task, taskIndex) => {
          const attached = stepWorkers(task)
          const groups = new Map<string, PresenceExecution[]>()
          for (const worker of byRank(attached)) {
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
              {groups.size ? (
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
                                {/* The row below carries the one status. */}
                                attempt {attempt.number}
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
      {unlinkedEnded.length ? (
        <div className="mt-4">
          <EndedRows
            rows={unlinkedEnded}
            statuses={grouped.statuses}
            now={now}
            render={(worker) => (
              <WorkerRow
                as="div"
                execution={worker}
                depth={0}
                now={now}
                onSelect={onSelect}
              />
            )}
          />
        </div>
      ) : null}
      <div className="mt-4 empty:hidden">
        <EarlierAgents executions={workers} now={now} onSelect={onSelect} />
      </div>
    </section>
  )
}
