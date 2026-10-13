'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import type {
  ActiveDeliveryScope,
  ActiveDeliveryWork,
} from '@876/projects/contracts'
import { ChevronDown, Sparkles } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { AgentRow, ExecutionHarnessChip } from './agent-row'
import { ExecutionList } from './execution-list'
import { TaskProgress } from './task-progress'
import { LiveChecklist } from './live-checklist'
import {
  executionChildren,
  isExecutionLive,
  leadExecution,
  runPhase,
  workExecutions,
} from '../execution-liveness'
import { formatCompactRelativeTime, formatRelativeTime } from '../relative-time'
import { nowLine } from '../now-line'
import '../live-delivery.css'

export function LiveScopeCard({
  scope,
  now,
  activityLimit = 5,
  work: assignedWork,
}: {
  scope: ActiveDeliveryScope
  now: number
  activityLimit?: number
  work?: ActiveDeliveryWork
}) {
  const work = assignedWork ?? scope.currentWork[0]
  const runKey = work?.run?.id ?? scope.scope.id
  const [expansion, setExpansion] = useState({ runKey, expanded: false })
  const expanded = expansion.runKey === runKey && expansion.expanded
  const id = useId()
  const executions = work ? workExecutions(work) : (scope.executions ?? [])
  const lead = leadExecution(executions, now)
  const children = executionChildren(executions)
  const live = executions.filter((execution) => isExecutionLive(execution, now))
  const state = scope.lifecycle?.state ?? 'waiting'
  const terminal =
    work?.run?.status === 'completed' ||
    work?.run?.status === 'failed' ||
    state === 'completed-recently' ||
    state === 'failed-recently'
  const status = terminal
    ? work?.run?.status === 'completed' || state === 'completed-recently'
      ? 'Completed'
      : 'Failed'
    : live.length
      ? 'Live'
      : state === 'paused'
        ? 'Paused'
        : state === 'blocked'
          ? 'Blocked'
          : 'Idle'
  const phase = runPhase(
    !assignedWork && state === 'verifying' ? 'verifying' : work?.run?.status
  )
  const projectName = scope.project.name.trim() || scope.project.key
  const title = assignedWork ? assignedWork.issue.title : scope.scope.title
  const description =
    work?.run?.status === 'verifying' ||
    (!assignedWork && state === 'verifying')
      ? (work?.currentStep?.title ?? nowLine(scope))
      : (work?.taskPreview?.current?.[0]?.title ??
        (!assignedWork ? scope.progress.current?.[0]?.title : undefined) ??
        work?.currentStep?.title ??
        (assignedWork ? 'Working' : nowLine(scope)))
  const lastActivity =
    work?.meaningfulActivityAt ??
    (assignedWork
      ? assignedWork.latestActivity.at
      : scope.clocks?.lastMeaningfulActivityAt) ??
    scope.lifecycle?.lastActivityAt
  const destination = assignedWork
    ? `/issues/${assignedWork.issue.identifier}`
    : scope.scope.kind === 'milestone'
      ? `/milestones/${scope.scope.id}`
      : scope.scope.kind === 'cycle'
        ? `/cycles/${scope.scope.id}`
        : `/issues/${work?.issue.identifier ?? scope.scope.identifier}`
  return (
    <article className="live-delivery border-line bg-surface min-w-0 rounded-[20px] border p-5">
      <header>
        <div className="flex min-w-0 items-center gap-1 text-xs sm:flex-wrap sm:gap-x-2 sm:gap-y-1">
          <span className="text-fg-muted min-w-0 truncate" title={projectName}>
            {projectName}
          </span>
          {work ? (
            <>
              <span aria-hidden className="text-fg-subtle">
                ·
              </span>
              <span className="text-fg shrink-0 font-mono">
                {work.issue.identifier}
              </span>
            </>
          ) : null}
          {scope.cycle ? (
            <Link
              href={`/cycles/${scope.cycle.id}`}
              className="border-line text-fg-muted max-w-32 truncate rounded-full border px-2 py-0.5"
              title={scope.cycle.name}
            >
              {scope.cycle.name}
            </Link>
          ) : null}
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 sm:gap-1.5">
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                live.length && !terminal
                  ? 'bg-good motion-safe:animate-pulse motion-reduce:animate-none'
                  : 'bg-fg-subtle'
              )}
            />
            <span
              className={
                live.length && !terminal ? 'text-good' : 'text-fg-muted'
              }
            >
              {status}
            </span>
            {lastActivity != null ? (
              <time
                suppressHydrationWarning
                className="text-fg-muted tabular-nums"
                dateTime={new Date(lastActivity * 1000).toISOString()}
                title={`Last updated ${formatRelativeTime(lastActivity, now)}`}
              >
                <span className="sr-only sm:not-sr-only">Last updated </span>
                {formatCompactRelativeTime(lastActivity, now)}
              </time>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => setExpansion({ runKey, expanded: !expanded })}
            aria-expanded={expanded}
            aria-controls={expanded ? id : undefined}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
            className="focus-visible:outline-info flex h-11 w-7 shrink-0 items-center justify-center rounded focus-visible:outline-2 sm:w-11"
          >
            <ChevronDown
              className={cn(
                'size-4 transition-transform motion-reduce:transition-none',
                expanded && 'rotate-180'
              )}
            />
          </button>
        </div>
        <h3
          className="text-fg mt-2 line-clamp-2 text-lg leading-6 font-semibold"
          title={title}
        >
          <Link href={destination} className="hover:underline">
            {title}
          </Link>
        </h3>
      </header>
      <div
        className="mt-3 flex min-w-0 items-center gap-2"
        aria-label={
          state === 'verifying' ? 'Current verification stage' : 'Current work'
        }
      >
        {work?.run ? (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-1 text-xs',
              phase.tone === 'good'
                ? 'bg-good-soft text-fg'
                : phase.tone === 'bad'
                  ? 'bg-bad-soft text-fg'
                  : 'bg-surface-2 text-fg-muted'
            )}
          >
            {phase.label}
          </span>
        ) : null}
        <span
          className={cn(
            'text-fg-muted min-w-0 text-sm',
            expanded ? 'break-words whitespace-normal' : 'truncate'
          )}
          title={description}
        >
          {description}
        </span>
      </div>
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
        {lead ? (
          <div className="min-w-0 flex-1 basis-52">
            <AgentRow execution={lead} now={now} />
          </div>
        ) : null}
        {!terminal && live.length ? (
          <span
            data-testid="agent-count"
            aria-label={`${live.length} executing`}
            title={`${live.length} executing`}
            className="text-fg-muted inline-flex items-center gap-1 text-xs"
          >
            <Sparkles aria-hidden className="size-3.5" />
            {live.length}
          </span>
        ) : null}
      </div>
      {children.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-fg-muted text-xs">
            Subagents {children.length} ·{' '}
            {
              children.filter((execution) => isExecutionLive(execution, now))
                .length
            }{' '}
            live
          </span>
          {children.slice(0, 4).map((execution) => (
            <ExecutionHarnessChip
              key={execution.id}
              execution={execution}
              now={now}
            />
          ))}
          {children.length > 4 ? (
            <span className="text-fg-muted text-xs">
              +{children.length - 4}
            </span>
          ) : null}
        </div>
      ) : null}
      {!terminal &&
      scope.signal?.state !== 'live' &&
      scope.signal?.lastSeenAt != null ? (
        <p className="text-fg-muted mt-2 text-xs">
          No signal · last seen{' '}
          {formatRelativeTime(scope.signal.lastSeenAt, now)}
        </p>
      ) : null}
      {expanded ? (
        <div id={id} className="border-line mt-3 space-y-3 border-t pt-3">
          {scope.summary?.trim() ? (
            <p className="text-fg-muted text-sm">{scope.summary}</p>
          ) : null}
          {children.length ||
          work?.run?.executionPattern === 'orchestrated' ||
          work?.run?.executionPattern === 'parallel' ? (
            <ExecutionList executions={executions} now={now} />
          ) : work?.run ? (
            <LiveChecklist
              key={work.run.id}
              runId={work.run.id}
              updatedAt={lastActivity ?? null}
            />
          ) : null}
          {scope.progress.verification ? (
            <p className="text-fg-muted text-xs">
              Verification: {scope.progress.verification.passed} passed,{' '}
              {scope.progress.verification.failed} failed,{' '}
              {scope.progress.verification.pending} pending
            </p>
          ) : null}
          {scope.recentEvents?.length ? (
            <section>
              <h4 className="text-fg text-sm font-medium">Recent activity</h4>
              <ul className="mt-2 space-y-2">
                {scope.recentEvents.slice(0, activityLimit).map((event) => (
                  <li
                    key={event.id}
                    className="text-fg-muted text-xs break-words"
                  >
                    {formatRelativeTime(event.at, now)} · {event.summary}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
      <TaskProgress
        scope={
          assignedWork
            ? {
                ...scope,
                progress: { ...scope.progress, tasks: assignedWork.taskCounts },
              }
            : scope
        }
      />
    </article>
  )
}
