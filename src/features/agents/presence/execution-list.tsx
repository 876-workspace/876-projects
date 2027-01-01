'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { useFleetFacts } from '@/features/agents/fleet/fleet-facts'
import { SessionFleetLine } from '@/features/agents/fleet/session-fleet-line'
import {
  AgentRow,
  agentAccentStyle,
  CurrentTaskLine,
  shownType,
  rowName,
} from './agent-row'
import { faceStatusText, faceTime, quotaResetLabel } from './row-face'
import {
  countsSummary,
  foldedLabel,
  groupRows,
  isUntitledName,
  rowStatus,
  staleLabel,
  type RowStatus,
} from './row-status'
import { StatusIcon } from './row-status-ui'
import { RetryLaunches } from './retry-launch'
import { useTickingNow } from './use-ticking-now'
import { LiveTodos } from './live-todos'
import { TaskProgress } from './task-blocks'
import type { PresenceExecution, PresenceState } from './types'

export const STATE_LABELS: Record<PresenceState, string> = {
  live: 'Live',
  quiet: 'No progress reported',
  lost: 'Telemetry lost',
  inactive: 'No recent activity',
  ended: 'Ended',
}

export const isFinished = (execution: PresenceExecution) =>
  execution.state === 'ended'

export function executionTree(executions: PresenceExecution[]) {
  const byId = new Map(executions.map((execution) => [execution.id, execution]))
  const seen = new Set<string>()
  const rows: { execution: PresenceExecution; depth: number }[] = []
  function visit(execution: PresenceExecution, depth: number) {
    if (seen.has(execution.id)) return
    seen.add(execution.id)
    rows.push({ execution, depth })
    for (const child of executions)
      if (child.parentId === execution.id) visit(child, depth + 1)
  }
  for (const execution of executions)
    if (!execution.parentId || !byId.has(execution.parentId))
      visit(execution, 0)
  for (const execution of executions) visit(execution, 0)
  return rows
}

/**
 * Animated open/close wrapper. Content mounts on first open and then stays so
 * the collapse can animate; `inert` removes it from focus and the a11y tree.
 */
export function Collapse({
  open,
  id,
  children,
}: {
  open: boolean
  id?: string
  children: React.ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  return (
    <div
      id={id}
      data-open={open}
      inert={!open}
      className="live-delivery-collapse"
    >
      <div>{mounted ? children : null}</div>
    </div>
  )
}

export function DetailsLink({
  execution,
  onSelect,
}: {
  execution: PresenceExecution
  onSelect?: (id: string) => void
}) {
  if (!onSelect) return null
  return (
    <button
      type="button"
      onClick={() => onSelect(execution.id)}
      className="text-fg-muted hover:text-fg hover:bg-filled focus-visible:outline-info inline-flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2"
      aria-label={`Open ${execution.role ?? 'agent'} session`}
      title="Open session"
    >
      <ChevronRight aria-hidden className="size-4" />
    </button>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      aria-hidden
      className={cn(
        'size-4 transition-transform duration-200 motion-reduce:transition-none',
        open && 'rotate-180'
      )}
    />
  )
}

/** Small uppercase section label shared by every worker list. */
export const SECTION_LABEL =
  'text-fg-muted text-[11px] font-semibold tracking-[0.06em] uppercase'

/** The one status line on a row's face: "Stopped: out of quota (resets 9:15 PM) · ended 21m ago". */
export function rowFaceLine(
  execution: PresenceExecution,
  status: RowStatus,
  now: number,
  routeResetAt: number | null = null
): { status: string; time: string | null } {
  if (status.stuckTool) return { status: status.stuckTool, time: null }
  const reset =
    status.face === 'out of quota'
      ? quotaResetLabel(execution, now, { routeResetAt })
      : null
  return {
    status: faceStatusText(status.label, status.face, reset),
    time: faceTime(execution, status.label, now),
  }
}

/** A quota route's known reset for this worker, from the fleet facts. */
export function useRouteResetAt(execution: PresenceExecution): number | null {
  const { routes } = useFleetFacts()
  return (
    routes.find(
      (entry) =>
        entry.observedByExecutionId === execution.id && entry.reason === 'quota'
    )?.resetAt ?? null
  )
}

/** Everything a row knows beyond its face, for the Details disclosure. */
function rowDetailLines(
  execution: PresenceExecution,
  status: RowStatus,
  tick: number
): string[] {
  const type = shownType(execution)
  return [
    status.kind === 'working' && status.stale
      ? staleLabel(tick - (execution.activity?.at ?? execution.lastActivityAt))
      : null,
    status.reason,
    status.hint,
    execution.summary?.trim() || null,
    type ? `Role: ${type}` : null,
    execution.assignment?.task
      ? `Task: ${execution.assignment.task.title}`
      : null,
    execution.assignment?.brief
      ? `Brief: ${execution.assignment.brief.title}`
      : null,
    execution.runtime
      ? `Runtime: ${execution.runtime.provider} (${execution.runtime.authority})${
          execution.runtime.accessMode
            ? ` · Access: ${execution.runtime.accessMode}`
            : ''
        }`
      : null,
  ].filter((line): line is string => Boolean(line))
}

/**
 * The attempts a row replaced, oldest first, each with why it stopped. The
 * "taken over" face is dropped so the attempt reads as it ended.
 */
function EarlierAttemptList({
  attempts,
  now,
  onSelect,
}: {
  attempts: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
}) {
  return (
    <section aria-label="Earlier attempts" data-testid="earlier-attempts">
      <h5 className={cn(SECTION_LABEL, 'mb-1.5')}>Earlier attempts</h5>
      <ol className="space-y-1 text-xs">
        {attempts.map((attempt, index) => {
          const own = rowStatus({ ...attempt, supersededBy: null }, now)
          const face = rowFaceLine(attempt, own, now)
          const label = `Attempt ${index + 1} · ${attempt.modelName ?? attempt.harnessName}`
          return (
            <li
              key={attempt.id}
              className="text-fg-muted flex min-w-0 items-center gap-2"
            >
              <StatusIcon status={own} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="text-fg">{label}</span>
                {` · ${face.status}${face.time ? ` · ${face.time}` : ''}`}
                {own.reason ? ` · ${own.reason}` : ''}
              </span>
              {onSelect ? (
                <button
                  type="button"
                  onClick={() => onSelect(attempt.id)}
                  className="text-info hover:bg-filled focus-visible:outline-info -my-2.5 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 focus-visible:outline-2"
                  aria-label={`Open attempt ${index + 1}`}
                >
                  Open
                </button>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/**
 * One worker as a flat row, never a card: a rail tinted with the agent's brand
 * accent (strong while live), indented a step per level up to two. Its face
 * follows the display standard: short name, model · harness · effort, and one
 * line with the status word, a fixed reason and one time. Everything else
 * (activity, todos, machine, telemetry, raw end text) is in Details.
 */
export function WorkerRow({
  execution,
  depth,
  now,
  onSelect,
  as: Tag = 'li',
  className,
  rail = true,
}: {
  execution: PresenceExecution
  depth: number
  now: number
  onSelect?: (id: string) => void
  as?: 'li' | 'div'
  className?: string
  /** Off when a parent already draws the rail, like the run timeline. */
  rail?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const tick = useTickingNow(now, execution.live)
  const status = rowStatus(execution, tick)
  const face = rowFaceLine(execution, status, tick, useRouteResetAt(execution))
  const name = rowName(execution)
  const details = rowDetailLines(execution, status, tick)
  const rawEnd = execution.endReason?.detail?.trim() || null
  const attempts = (execution.earlierAttempts?.length ?? 0) + 1
  const activity =
    execution.activity && !isFinished(execution)
      ? execution.activity.text
      : execution.currentTask && execution.currentTask !== execution.title
        ? execution.currentTask
        : null
  return (
    <Tag
      data-agent={execution.id}
      data-depth={depth}
      data-live={execution.live}
      style={{
        ...agentAccentStyle(execution),
        ...(depth > 0
          ? { marginInlineStart: Math.min(depth, 2) * 12 }
          : undefined),
      }}
      className={cn('min-w-0', rail && 'agent-rail ps-3', className)}
    >
      <AgentRow
        execution={execution}
        now={now}
        size="sm"
        titleNode={
          onSelect ? (
            <button
              type="button"
              className="text-left [overflow-wrap:anywhere] hover:underline"
              onClick={() => onSelect(execution.id)}
            >
              {name}
            </button>
          ) : undefined
        }
        trailing={
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-1">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              aria-label={`${open ? 'Hide' : 'Show'} details for ${name}`}
              onClick={() => setOpen(!open)}
              className="text-fg-muted hover:text-fg hover:bg-filled focus-visible:outline-info -my-2 flex size-11 items-center justify-center rounded-lg focus-visible:outline-2"
            >
              <Chevron open={open} />
            </button>
          </div>
        }
      />
      <div className="mt-1.5 ps-10">
        <div
          data-testid="row-status"
          data-status={status.kind}
          data-face={status.face ?? undefined}
          className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
        >
          <StatusIcon status={status} />
          <span
            data-testid="row-face"
            className="text-xs [overflow-wrap:anywhere]"
          >
            <span
              className={cn(
                status.tone === 'bad' && 'text-bad font-medium',
                status.tone === 'live' && 'text-good font-medium',
                status.tone === 'good' && 'text-fg font-medium',
                status.tone === 'muted' && 'text-fg-muted'
              )}
            >
              {face.status}
            </span>
            {face.time ? (
              <time
                suppressHydrationWarning
                data-testid="row-elapsed"
                className="text-fg-muted tabular-nums"
              >
                {' · '}
                {face.time}
              </time>
            ) : null}
          </span>
          {attempts > 1 ? (
            <button
              type="button"
              data-testid="row-attempts"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
              className="text-fg-muted hover:text-fg hover:bg-filled focus-visible:outline-info -my-2.5 inline-flex min-h-11 items-center rounded-lg px-2 text-xs tabular-nums focus-visible:outline-2"
            >
              {attempts} attempts
            </button>
          ) : null}
          {(status.label === 'Done' || execution.outcome === 'failed') &&
          execution.report &&
          onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(execution.id)}
              className="text-info hover:bg-filled focus-visible:outline-info -my-2.5 inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-medium focus-visible:outline-2"
            >
              Review
            </button>
          ) : null}
        </div>
      </div>
      <Collapse open={open} id={id}>
        <div data-testid="row-details" className="space-y-3 ps-10 pt-3">
          {details.length ? (
            <div data-testid="failure-reason" className="space-y-1 text-xs">
              {details.map((line, index) => (
                <p
                  key={`${index}-${line}`}
                  className={cn(
                    '[overflow-wrap:anywhere]',
                    index === 0 ? 'text-fg' : 'text-fg-muted'
                  )}
                >
                  {line}
                </p>
              ))}
            </div>
          ) : null}
          {rawEnd ? (
            <p
              data-testid="raw-end-text"
              className="text-fg-muted bg-filled rounded-lg px-2.5 py-2 font-mono text-[11px] leading-4 [overflow-wrap:anywhere] whitespace-pre-wrap"
            >
              {rawEnd}
            </p>
          ) : null}
          {activity ? (
            <CurrentTaskLine
              text={activity}
              live={execution.live}
              at={execution.activity?.at}
              now={execution.activity ? now : undefined}
            />
          ) : null}
          {!isFinished(execution) ? (
            <TaskProgress
              counts={execution.taskCounts}
              label={`${name} tasks`}
            />
          ) : null}
          <SessionFleetLine execution={execution} now={now} />
          {execution.todos.length > 0 ? (
            <LiveTodos todos={execution.todos} owner={execution} />
          ) : null}
          {execution.earlierAttempts?.length ? (
            <EarlierAttemptList
              attempts={execution.earlierAttempts}
              now={tick}
              onSelect={onSelect}
            />
          ) : null}
          {onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(execution.id)}
              className="text-info hover:bg-filled focus-visible:outline-info -ms-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm focus-visible:outline-2"
            >
              Open session
            </button>
          ) : null}
        </div>
      </Collapse>
    </Tag>
  )
}

const newestFirst = (a: PresenceExecution, b: PresenceExecution) =>
  (b.finishedAt ?? -1) - (a.finishedAt ?? -1) || a.id.localeCompare(b.id)

/**
 * Splits agents into the rows that stay in view (running, queued and needing
 * attention) and the ones behind the one line of `AgentFold`. A finished or
 * quiet agent stays, right before its first child, while an agent under it is
 * in view, so no child loses its parent.
 */
export function foldAgents(executions: PresenceExecution[], now: number) {
  const { live, queued, attention, done, quiet, statuses, counts } = groupRows(
    executions,
    now
  )
  const hidden = new Map([...done, ...quiet].map((row) => [row.id, row]))
  const inView: PresenceExecution[] = []
  for (const row of [...live, ...queued, ...attention]) {
    const parents: PresenceExecution[] = []
    let parent = row.parentId ? hidden.get(row.parentId) : undefined
    while (parent) {
      hidden.delete(parent.id)
      parents.unshift(parent)
      parent = parent.parentId ? hidden.get(parent.parentId) : undefined
    }
    inView.push(...parents, row)
  }
  // A quiet row pulled into view is counted by the word on its face.
  const shown = { ...counts, stopped: 0 }
  for (const row of quiet) {
    if (hidden.has(row.id)) continue
    const { label } = statuses.get(row.id)!
    if (label === 'Done') shown.done += 1
    else if (label === 'Inactive') shown.attention += 1
    else shown.stopped += 1
  }
  const sortedQuiet = quiet
    .filter((row) => hidden.has(row.id))
    .sort(newestFirst)
  // An attempt replaced by one in this list is in that row's attempt
  // history, so it leaves the live view once the relaunch is under way.
  const ids = new Set(executions.map((execution) => execution.id))
  return {
    statuses,
    counts: shown,
    live,
    inView,
    finished: done.filter((row) => hidden.has(row.id)).sort(newestFirst),
    failures: launchFailureGroups(sortedQuiet, statuses),
    earlier: sortedQuiet.filter(
      (execution) =>
        !statuses.get(execution.id)?.launchFailed &&
        !(execution.supersededBy && ids.has(execution.supersededBy))
    ),
  }
}

/** Whether a fold is open, held above it so it survives a change of layout. */
export type FoldState = readonly [
  open: boolean,
  setOpen: (open: boolean) => void,
]

/**
 * The rows in view, then finished agents and earlier attempts behind one line
 * that opens in place: "18 finished · 2 earlier attempts". When an agent
 * finishes while focus is in its row, focus moves to the line.
 */
export function AgentFold({
  finished,
  earlier = [],
  statuses,
  now,
  onSelect,
  state,
  renderFinished,
  className,
  children,
}: {
  finished: PresenceExecution[]
  /** Replaced attempts and other quiet rows, listed after the finished ones. */
  earlier?: PresenceExecution[]
  statuses: Map<string, RowStatus>
  now: number
  onSelect?: (id: string) => void
  state?: FoldState
  renderFinished?: (execution: PresenceExecution) => React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  const id = useId()
  const own = useState(false)
  const [open, setOpen] = state ?? own
  const line = useRef<HTMLButtonElement>(null)
  const focusedAgent = useRef<string | null>(null)
  useLayoutEffect(() => {
    // React sends no blur for a removed row, so its id is still here.
    if (!finished.some((row) => row.id === focusedAgent.current)) return
    const active = document.activeElement
    if (!active || active === document.body) line.current?.focus()
  })
  return (
    <div
      className={className}
      onFocus={(event) => {
        focusedAgent.current =
          event.target.closest<HTMLElement>('[data-agent]')?.dataset.agent ??
          null
      }}
      onBlur={(event) => {
        // Leaving the window keeps the row focused for the return.
        if (document.activeElement !== event.target) focusedAgent.current = null
      }}
    >
      {children}
      {finished.length || earlier.length ? (
        <div data-testid="finished-agents" className="mt-3 first:mt-0">
          <button
            ref={line}
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={id}
            className={cn(
              SECTION_LABEL,
              'hover:text-fg focus-visible:outline-info flex min-h-11 items-center gap-1.5 rounded focus-visible:outline-2'
            )}
          >
            <span className="font-normal tracking-normal normal-case">
              {foldedLabel(finished.length, earlier, statuses)}
            </span>
            <Chevron open={open} />
          </button>
          <Collapse open={open} id={id}>
            <ol className="space-y-4 pt-3">
              {executionTree(finished).map(({ execution, depth }) =>
                renderFinished ? (
                  <li key={execution.id} className="min-w-0">
                    {renderFinished(execution)}
                  </li>
                ) : (
                  <FinishedRow
                    key={execution.id}
                    execution={execution}
                    depth={depth}
                    now={now}
                    onSelect={onSelect}
                  />
                )
              )}
              {executionTree(earlier).map(({ execution, depth }) => {
                const status = statuses.get(execution.id)
                return status?.untitled ? (
                  <LaunchFailureLine
                    key={execution.id}
                    execution={execution}
                    status={status}
                    now={now}
                  />
                ) : (
                  <FinishedRow
                    key={execution.id}
                    execution={execution}
                    depth={depth}
                    now={now}
                    onSelect={onSelect}
                  />
                )
              })}
            </ol>
          </Collapse>
        </div>
      ) : null}
    </div>
  )
}

/**
 * The agents under an orchestrator: the ones that matter now, failed launches,
 * then the line with the finished ones. The header still counts them all.
 */
export function LiveWorkers({
  executions,
  now,
  onSelect,
  fold,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
  fold?: FoldState
}) {
  const { inView, finished, earlier, failures, statuses, counts } = foldAgents(
    executions,
    now
  )
  if (![inView, finished, earlier, failures].some((rows) => rows.length))
    return null
  const summary = countsSummary(counts)
  return (
    <AgentFold
      className="space-y-3"
      finished={finished}
      earlier={earlier}
      statuses={statuses}
      now={now}
      onSelect={onSelect}
      state={fold}
    >
      {inView.length || finished.length ? (
        <section aria-label="Current" data-testid="agent-workers">
          <h4 className={cn(SECTION_LABEL, inView.length && 'mb-3')}>
            Agents
            {summary ? (
              <span className="font-normal tracking-normal normal-case">
                {' '}
                · {summary}
              </span>
            ) : null}
          </h4>
          {inView.length ? (
            <ol className="space-y-4">
              {/* By status, then each row's own workers straight after it. */}
              {executionTree(inView).map(({ execution }) => (
                <WorkerRow
                  key={execution.id}
                  execution={execution}
                  depth={Math.max(0, execution.depth - 1)}
                  now={now}
                  onSelect={onSelect}
                />
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
      <LaunchFailures
        failures={failures}
        statuses={statuses}
        now={now}
        onSelect={onSelect}
        pool={executions}
      />
    </AgentFold>
  )
}

function FinishedRow({
  execution,
  depth,
  now,
  onSelect,
}: {
  execution: PresenceExecution
  depth: number
  now: number
  onSelect?: (id: string) => void
}) {
  return (
    <WorkerRow
      execution={execution}
      depth={depth}
      now={now}
      onSelect={onSelect}
      className="live-delivery-settle"
    />
  )
}

/** A launch that never got going: one compact line, not a card. */
function LaunchFailureLine({
  execution,
  status,
  now,
  onSelect,
  retryPool,
}: {
  execution: PresenceExecution
  status: RowStatus
  now: number
  onSelect?: (id: string) => void
  /** Agents whose models the Retry picker offers; no Retry without it. */
  retryPool?: PresenceExecution[]
}) {
  const face = rowFaceLine(execution, status, now)
  const who =
    [
      isUntitledName(execution.title) ? null : rowName(execution),
      execution.modelName ?? execution.harnessName,
    ]
      .filter(Boolean)
      .join(' · ') || 'Worker'
  const attempts = (execution.earlierAttempts?.length ?? 0) + 1
  // "Stopped: out of quota" carries the reset time; the other causes read
  // better as the plain cause.
  const why =
    status.face === 'out of quota'
      ? face.status
      : (status.launchCause ?? face.status)
  return (
    <li
      data-testid="launch-failure"
      className="text-fg-muted flex min-w-0 flex-wrap items-center gap-2 text-xs"
    >
      <StatusIcon status={status} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="text-fg font-medium">{who}</span>
        {` · ${why}${face.time ? ` · ${face.time}` : ''}`}
        {attempts > 1 ? ` · ${attempts} attempts` : ''}
      </span>
      {retryPool ? (
        <RetryLaunches
          rows={[execution]}
          pool={retryPool}
          cause={status.launchCause ?? null}
        />
      ) : null}
      {onSelect ? (
        <button
          type="button"
          onClick={() => onSelect(execution.id)}
          className="text-info hover:bg-filled focus-visible:outline-info -my-2.5 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 focus-visible:outline-2"
          aria-label={`Open ${who}`}
        >
          Open
        </button>
      ) : null}
    </li>
  )
}

/** "4 launches failed: model not available". */
export function launchFailureLabel(count: number, cause: string | null) {
  const head = `${count} ${count === 1 ? 'launch' : 'launches'} failed`
  return cause && cause !== 'never started' ? `${head}: ${cause}` : head
}

/**
 * Launches that never got going, as one short row per cause instead of a
 * card each: "4 launches failed: model not available". Expands in place to
 * one line per failed task.
 */
function LaunchFailureGroup({
  cause,
  rows,
  statuses,
  now,
  onSelect,
  pool,
}: {
  cause: string | null
  rows: PresenceExecution[]
  statuses: Map<string, RowStatus>
  now: number
  onSelect?: (id: string) => void
  /** Every agent on the card, for the Retry model picker. */
  pool: PresenceExecution[]
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const first = statuses.get(rows[0]!.id)!
  return (
    <div data-testid="launch-failure-row">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={id}
          className="text-fg-muted hover:text-fg focus-visible:outline-info flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded text-left text-xs focus-visible:outline-2"
        >
          <StatusIcon status={first} />
          <span className="text-fg min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
            {launchFailureLabel(rows.length, cause)}
          </span>
          <Chevron open={open} />
        </button>
        <RetryLaunches rows={rows} pool={pool} cause={cause} />
      </div>
      <Collapse open={open} id={id}>
        <ol className="space-y-1 ps-6 pt-1">
          {rows.map((execution) => (
            <LaunchFailureLine
              key={execution.id}
              execution={execution}
              status={statuses.get(execution.id)!}
              now={now}
              onSelect={onSelect}
              retryPool={rows.length > 1 ? pool : undefined}
            />
          ))}
        </ol>
      </Collapse>
    </div>
  )
}

/** Failed launches grouped by cause, in first-seen order. */
export function launchFailureGroups(
  rows: PresenceExecution[],
  statuses: Map<string, RowStatus>
): [string | null, PresenceExecution[]][] {
  const groups = new Map<string | null, PresenceExecution[]>()
  for (const row of rows) {
    const s = statuses.get(row.id)
    if (!s?.launchFailed) continue
    const cause = s.launchCause ?? null
    groups.set(cause, [...(groups.get(cause) ?? []), row])
  }
  return [...groups.entries()]
}

/** Launches that never got going, as one short row per cause. */
export function LaunchFailures({
  failures,
  statuses,
  now,
  onSelect,
  pool,
}: {
  failures: ReturnType<typeof launchFailureGroups>
  statuses: Map<string, RowStatus>
  now: number
  onSelect?: (id: string) => void
  /** Every agent on the card, for the Retry model picker. */
  pool: PresenceExecution[]
}) {
  if (!failures.length) return null
  return (
    <section
      aria-label="Launch failures"
      data-testid="launch-failures"
      className="space-y-1"
    >
      {failures.map(([cause, rows]) => (
        <LaunchFailureGroup
          key={cause ?? ''}
          cause={cause}
          rows={rows}
          statuses={statuses}
          now={now}
          onSelect={onSelect}
          pool={pool}
        />
      ))}
    </section>
  )
}

const STEP_DOT: Record<PresenceState, string> = {
  live: 'bg-good',
  quiet: 'bg-warn',
  lost: 'bg-warn',
  inactive: 'bg-fg-muted',
  ended: 'bg-fg-muted',
}

/**
 * Chain workflow: every worker as a step on a vertical timeline (connector
 * line, step dots), in start order. Finished steps move behind the line below.
 */
export function WorkerTimeline({
  executions,
  now,
  onSelect,
  fold,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
  fold?: FoldState
}) {
  const { inView, finished, earlier, failures, statuses } = foldAgents(
    executions,
    now
  )
  const steps = executionTree(inView)
  if (![steps, finished, earlier, failures].some((rows) => rows.length))
    return null
  return (
    <section
      aria-label="Run timeline"
      data-testid="agent-workers"
      data-layout="timeline"
    >
      <h4 className={cn(SECTION_LABEL, 'mb-3')}>Run timeline</h4>
      <AgentFold
        className="space-y-3"
        finished={finished}
        earlier={earlier}
        statuses={statuses}
        now={now}
        onSelect={onSelect}
        state={fold}
      >
        {steps.length ? (
          <ol data-testid="worker-timeline">
            {steps.map(({ execution, depth }, index) => {
              const last = index === steps.length - 1
              return (
                <li
                  key={execution.id}
                  data-depth={depth}
                  data-state={execution.state}
                  className={cn(
                    'relative min-w-0 pl-6',
                    isFinished(execution) && 'live-delivery-settle',
                    last ? 'pb-0' : 'pb-4'
                  )}
                >
                  {last ? null : (
                    <span
                      aria-hidden
                      className="bg-line absolute top-[22px] -bottom-2.5 left-1.5 w-px"
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute top-2.5 left-0 inline-flex size-3"
                  >
                    {execution.live ? (
                      <span className="live-delivery-ping" />
                    ) : null}
                    <span
                      className={cn(
                        'ring-card relative size-3 rounded-full ring-2 transition-colors duration-300 motion-reduce:transition-none',
                        STEP_DOT[execution.state]
                      )}
                    />
                  </span>
                  <WorkerRow
                    as="div"
                    execution={execution}
                    depth={depth}
                    now={now}
                    onSelect={onSelect}
                    rail={false}
                    className="pt-1"
                  />
                </li>
              )
            })}
          </ol>
        ) : null}
        <LaunchFailures
          failures={failures}
          statuses={statuses}
          now={now}
          onSelect={onSelect}
          pool={executions}
        />
      </AgentFold>
    </section>
  )
}
