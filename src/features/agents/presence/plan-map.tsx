import { useState } from 'react'
import type { Run } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import {
  AgentFold,
  foldAgents,
  LaunchFailures,
  WorkerRow,
  type FoldState,
} from './execution-list'
import {
  PhaseTimeline,
  type TimelineItem,
} from '@/design-system/data/phase-timeline'
import { activityVerb, PlanSubsteps, todoTimelineState } from './plan-step'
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
  fold: foldState,
}: {
  todos: PresenceTodo[]
  workers: PresenceExecution[]
  attempts: NonNullable<Run['attempts']>
  now: number
  onSelect?: (id: string) => void
  /** Only genuinely pending requests; they mark a step "Needs you". */
  accessRequests?: PresenceAccessRequest[]
  /** The line below the plan, for agents on no step. */
  fold?: FoldState
}) {
  const ownFold = useState(false)
  const lineState = foldState ?? ownFold
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({})
  /** The agents behind the line under the plan in the last render. */
  const [line, setLine] = useState<string[] | null>(null)
  const handoffs = useNewEvidence(
    workers
      .filter(
        (worker) =>
          worker.state === 'ended' && worker.report?.status === 'final'
      )
      .map((worker) => worker.id)
  )
  const arrived = useNewEvidence(
    workers.filter((worker) => worker.live).map((worker) => worker.id)
  )
  // Live, queued, then needs attention. Finished agents sit behind a line on
  // their step; quiet and replaced rows behind the one below the plan.
  const fold = foldAgents(workers, now)
  const rank = new Map(fold.inView.map((worker, index) => [worker.id, index]))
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
  const unlinked = byRank(workers.filter((worker) => !linked.has(worker.id)))
  const finishedOn = (task: PresenceTodo) => {
    const attached = stepWorkers(task)
    return fold.finished.filter((worker) => attached.includes(worker))
  }
  const lineFinished = fold.finished.filter((worker) => !linked.has(worker.id))
  // A step takes over the line's state once, when its first finished agents
  // come from there; the first plan takes them from the list it replaces.
  const fresh = todos.filter(
    (task) => !(task.id in openSteps) && finishedOn(task).length
  )
  if (fresh.length)
    setOpenSteps({
      ...openSteps,
      ...Object.fromEntries(
        fresh.map((task) => [
          task.id,
          lineState[0] &&
            (!line || finishedOn(task).some(({ id }) => line.includes(id))),
        ])
      ),
    })
  if (
    line?.length !== lineFinished.length ||
    lineFinished.some(({ id }) => !line.includes(id))
  )
    setLine(lineFinished.map(({ id }) => id))
  const items: TimelineItem[] = todos.map((task) => {
    const attached = stepWorkers(task)
    const groups = new Map<string, PresenceExecution[]>()
    for (const worker of byRank(attached)) {
      const attempt = attempts.find((entry) => entry.executionId === worker.id)
      const key = attempt?.issueId ?? worker.id
      groups.set(key, [...(groups.get(key) ?? []), worker])
    }
    const finished = finishedOn(task)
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
    // The worker's own todos stay separate from the phase progress; the
    // latest activity is the step summary.
    const substeps =
      active && liveWorker && attached.length <= 1
        ? liveWorker.todos
            .filter((todo) => todo.status !== 'skipped')
            .slice(-4)
            .map((todo) => ({
              id: todo.id,
              title: todo.title,
              current: todo.status === 'in-progress',
            }))
        : []
    const stepWorker = (worker: PresenceExecution) => {
      const attempt = attempts.find((entry) => entry.executionId === worker.id)
      const latest =
        attempt &&
        Math.max(
          ...attempts
            .filter((entry) => entry.issueId === attempt.issueId)
            .map((entry) => entry.number)
        )
      return (
        <div
          key={worker.id}
          className={cn(
            'min-w-0',
            attempt && latest && attempt.number < latest && 'opacity-60',
            handoffs.has(worker.id) && 'live-delivery-handoff',
            arrived.has(worker.id) && 'live-delivery-arrive'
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
            <p className="sr-only">{task.workerStates[worker.id]}</p>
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
    }
    const last = attached[attached.length - 1]
    const lastStatus = idle && last ? rowStatus(last, now) : null
    const state = todoTimelineState(task.status, idle)
    return {
      id: task.id,
      state,
      needsYou,
      // `rank` holds the agents in view, so a completed step never folds one.
      keepVisible: needsYou || attached.some((worker) => rank.has(worker.id)),
      title: <span className="[overflow-wrap:anywhere]">{task.title}</span>,
      summary: liveWorker?.activity?.text,
      reason: lastStatus
        ? `Worker ended: ${lastStatus.label}`
        : 'No worker running.',
      trailing:
        state === 'current' && liveWorker
          ? activityVerb(liveWorker.activity?.kind)
          : task.status === 'completed' && durations.length
            ? formatElapsed(Math.max(...durations))
            : task.status === 'skipped'
              ? 'Skipped'
              : undefined,
      children:
        substeps.length || groups.size || finished.length ? (
          <AgentFold
            finished={finished}
            statuses={fold.statuses}
            now={now}
            state={[
              openSteps[task.id] ?? false,
              (open) =>
                setOpenSteps((steps) => ({ ...steps, [task.id]: open })),
            ]}
            renderFinished={stepWorker}
          >
            {substeps.length ? <PlanSubsteps substeps={substeps} /> : null}
            {groups.size ? (
              <div className="mt-3 grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2">
                {[...groups.entries()].map(([key, group]) => (
                  <div key={key} className="min-w-0 space-y-4">
                    {group.map(stepWorker)}
                  </div>
                ))}
              </div>
            ) : null}
          </AgentFold>
        ) : undefined,
    } satisfies TimelineItem
  })
  return (
    <section aria-label="Plan map">
      <PhaseTimeline items={items} label="Plan steps" />
      <AgentFold
        className="mt-5 space-y-4 empty:hidden"
        finished={lineFinished}
        earlier={fold.earlier}
        statuses={fold.statuses}
        now={now}
        onSelect={onSelect}
        state={lineState}
      >
        {unlinked.length ? (
          <div className="grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2">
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
        <LaunchFailures
          failures={fold.failures}
          statuses={fold.statuses}
          now={now}
          onSelect={onSelect}
          pool={workers}
        />
      </AgentFold>
    </section>
  )
}
