'use client'
import { isTerminalRun, isSuccessfulRun } from '@876/projects/contracts'

import Link from 'next/link'
import type { LiveFreshness } from '@/types/live-delivery-client'
import { useId, useState } from 'react'
import type {
  ActiveDeliveryScope,
  ActiveDeliveryWork,
} from '@876/projects/contracts'
import { ChevronDown } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { AgentRow, ExecutionHarnessChip } from './agent-row'
import { ExecutionList } from './execution-list'
import { TaskProgress } from './task-progress'
import { LiveTodos } from './live-todos'
import {
  executionChildren,
  isExecutionLive,
  leadExecution,
  runPhase,
  workExecutions,
} from '../execution-liveness'
import { formatCompactRelativeTime, formatRelativeTime } from '../relative-time'
import { currentWorkLabel } from '../current-work-label'
import { displayStateLabel } from '../display-state'
import {
  isSemanticTaskClass,
  selectLiveHeadline,
} from '@876/projects/contracts'
import '../live-delivery.css'

export function LiveScopeCard({
  scope,
  now,
  work: assignedWork,
  variant = 'standalone',
  freshness = 'fresh',
}: {
  scope: ActiveDeliveryScope
  now: number
  work?: ActiveDeliveryWork
  variant?: 'standalone' | 'embedded'
  freshness?: LiveFreshness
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
    (work?.run != null && isTerminalRun(work.run)) ||
    state === 'completed-recently' ||
    state === 'failed-recently'
  const status =
    scope.lifecycle?.label ??
    (state === 'ready-to-finalize'
      ? 'Ready to finalize'
      : state === 'needs-attention'
        ? 'Needs attention'
        : state === 'interrupted-recently' ||
            work?.run?.result === 'interrupted'
          ? 'Interrupted'
          : work?.runtimeState
            ? displayStateLabel(work.runtimeState)
            : lead?.displayState
              ? displayStateLabel(lead.displayState.state)
              : terminal
                ? (work?.run != null && isSuccessfulRun(work.run)) ||
                  (!work?.run && state === 'completed-recently')
                  ? 'Completed'
                  : 'Failed'
                : live.length
                  ? 'Live'
                  : freshness !== 'fresh'
                    ? 'Reconnecting…'
                    : state === 'paused'
                      ? 'Paused'
                      : state === 'blocked'
                        ? 'Blocked'
                        : 'Idle')
  const fallbackPhase = runPhase(
    !assignedWork && state === 'verifying' ? 'verifying' : work?.run?.status
  )
  const phase = work?.activity
    ? { label: work.activity.pill, tone: fallbackPhase.tone }
    : fallbackPhase
  const projectName = scope.project.name.trim() || scope.project.key
  const title = assignedWork ? assignedWork.issue.title : scope.scope.title
  const headlineTasks = (
    work?.taskPreview?.current ??
    scope.progress.current ??
    []
  )
    .filter((task) => isSemanticTaskClass(task.taskClass ?? null))
    .map((task) => ({
      title: task.title,
      activeForm: task.activeForm ?? null,
      status: task.status,
      taskClass: task.taskClass ?? null,
      lintFlagged: task.headlineEligible === false,
      headlineEligible: task.headlineEligible,
    }))
  const fallbackCopy = assignedWork ? 'Working' : currentWorkLabel(scope)
  const selectedHeadline =
    selectLiveHeadline({
      tasks: headlineTasks,
      activeStepTitle:
        work?.currentStep?.status === 'running' ? work.currentStep.title : null,
      issueTitle: work?.issue.title ?? '',
    }) || fallbackCopy
  // The title link already names the issue; repeating it as the description
  // renders the title twice. Prefer the lifecycle-aware fallback instead.
  const description =
    selectedHeadline === title
      ? fallbackCopy === title
        ? 'Working'
        : fallbackCopy
      : selectedHeadline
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
  const embedded = variant === 'embedded'
  return (
    <article
      className={
        embedded
          ? 'live-delivery @container min-w-0 pt-2 pb-4'
          : 'live-delivery border-line bg-card @container min-w-0 rounded-[20px] border px-5 pt-2 pb-5'
      }
    >
      <header>
        <div className="flex min-w-0 items-center gap-1 text-xs @min-[26rem]:flex-wrap @min-[26rem]:gap-x-2 @min-[26rem]:gap-y-1">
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
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 @min-[26rem]:gap-1.5">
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
                <span className="sr-only @min-[26rem]:not-sr-only">
                  Last updated{' '}
                </span>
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
            className="focus-visible:outline-info flex h-11 w-7 shrink-0 items-center justify-center rounded focus-visible:outline-2 @min-[26rem]:w-11"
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
        className="mt-3 flex min-w-0 flex-col items-start gap-1.5 @min-[30rem]:flex-row @min-[30rem]:items-center @min-[30rem]:gap-2"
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
            expanded
              ? 'break-words whitespace-normal'
              : 'line-clamp-2 break-words @min-[30rem]:line-clamp-1'
          )}
          title={description}
        >
          {description}
        </span>
      </div>
      {lead ? (
        <div className="mt-3 min-w-0">
          <AgentRow
            execution={lead}
            now={now}
            executingCount={!terminal && live.length ? live.length : undefined}
          />
        </div>
      ) : null}
      {children.length ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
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
          {!live.length && lead ? (
            <p className="text-fg-muted text-xs">
              Recorded Execution status: {lead.status}
            </p>
          ) : null}
          {scope.summary?.trim() ? (
            <p className="text-fg-muted text-sm">{scope.summary}</p>
          ) : null}
          {children.length ||
          work?.run?.executionPattern === 'orchestrated' ||
          work?.run?.executionPattern === 'parallel' ? (
            <ExecutionList executions={executions} now={now} />
          ) : work?.run ? (
            <LiveTodos
              key={work.run.id}
              runId={work.run.id}
              updatedAt={lastActivity ?? null}
              now={now}
            />
          ) : null}
          {scope.progress.verification ? (
            <p className="text-fg-muted text-xs">
              Verification: {scope.progress.verification.passed} passed,{' '}
              {scope.progress.verification.failed} failed,{' '}
              {scope.progress.verification.pending} pending
            </p>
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
