'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { ProjectMark } from '@876/projects-ui/project-mark'
import { CheckCircle, ChevronDown } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { ExecutionIdentity } from './execution-identity'
import { ExecutionList } from './execution-list'
import { TaskProgress } from './task-progress'
import { DevelopmentLink } from './development-link'
import { mostLiveExecution } from '../execution-liveness'
import { formatDuration, formatRelativeTime } from '../relative-time'
import { nowLine } from '../now-line'
import '../live-delivery.css'

export function LiveScopeCard({
  scope,
  now,
  activityLimit = 5,
}: {
  scope: ActiveDeliveryScope
  now: number
  activityLimit?: number
}) {
  const work = scope.currentWork[0]
  const runKey = scope.currentWork
    .map((item) => item.run?.id ?? item.issue.id)
    .join(':')
  const [expansion, setExpansion] = useState({ runKey, expanded: false })
  const expanded = expansion.runKey === runKey && expansion.expanded
  const id = useId()
  const executions =
    scope.executions ??
    scope.currentWork
      .flatMap((item) => [
        ...(item.orchestrator ? [item.orchestrator] : []),
        ...item.activeExecutions,
      ])
      .filter(
        (execution, index, all) =>
          all.findIndex((item) => item.id === execution.id) === index
      )
  const lead =
    executions.find(
      (execution) =>
        execution.parentExecutionId === null &&
        execution.presence?.state === 'live'
    ) ?? mostLiveExecution(executions)
  const state = scope.lifecycle?.state ?? 'waiting'
  const terminal = state === 'completed-recently' || state === 'failed-recently'
  const degraded = !terminal && scope.signal && scope.signal.state !== 'live'
  const liveSince = scope.clocks?.liveSince
  const started = scope.clocks?.currentWorkStartedAt
  const links = [
    { label: 'Project', href: `/projects/${scope.project.id}` },
    ...(scope.scope.kind === 'milestone'
      ? [{ label: 'Milestone', href: `/milestones/${scope.scope.id}` }]
      : []),
    ...(work
      ? [{ label: 'Issue', href: `/issues/${work.issue.identifier}` }]
      : []),
    ...(work?.run
      ? [{ label: 'Run', href: `/delivery/runs/${work.run.id}` }]
      : []),
  ]
  return (
    <article className="live-delivery border-line bg-surface min-w-0 rounded-xl border p-4">
      <header>
        <div className="flex min-w-0 items-center gap-2">
          <ProjectMark
            name={scope.project.name}
            identity={scope.project.identity}
          />
          <span
            className="text-fg min-w-0 flex-1 truncate text-sm font-semibold"
            title={scope.project.name}
          >
            {scope.project.name}
          </span>
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 text-xs',
              terminal ? 'text-fg-muted' : degraded ? 'text-warn' : 'text-good'
            )}
          >
            {state === 'verifying' ? (
              <CheckCircle aria-hidden className="size-4" />
            ) : null}
            {terminal
              ? state === 'completed-recently'
                ? 'Completed'
                : 'Failed'
              : degraded
                ? 'No signal'
                : state === 'live'
                  ? 'Live'
                  : state.replaceAll('-', ' ')}
            {!terminal && !degraded && liveSince != null
              ? ` · ${formatDuration(Math.max(0, now - liveSince))}`
              : ''}
          </span>
        </div>
        {scope.milestoneBreadcrumb || scope.cycle ? (
          <p className="text-fg-muted mt-2 text-xs">
            {[scope.milestoneBreadcrumb?.title, scope.cycle?.name]
              .filter(Boolean)
              .join(' · ')}
          </p>
        ) : null}
        <h3 className="text-fg mt-3 line-clamp-2 text-lg leading-6 font-semibold">
          {scope.scope.title}
        </h3>
        {scope.summary?.trim() ? (
          <p className="text-fg-muted mt-1 line-clamp-2 text-sm">
            {scope.summary}
          </p>
        ) : null}
        {work ? (
          <p className="text-fg-muted mt-2 flex flex-wrap gap-x-2 text-xs">
            <span>{work.issue.identifier}</span>
            {work.run ? (
              <>
                <span aria-hidden>·</span>
                <span className="capitalize">
                  {work.run.executionPattern ?? work.run.strategy}
                </span>
                <span aria-hidden>·</span>
                <span>Run #{work.run.number}</span>
              </>
            ) : null}
          </p>
        ) : null}
      </header>
      {state === 'verifying' && work?.currentStep ? (
        <p
          className="text-fg-muted mt-3 flex items-start gap-1 text-xs"
          aria-label="Current verification stage"
        >
          <CheckCircle aria-hidden className="size-4 shrink-0" />
          {work.currentStep.title}
        </p>
      ) : null}
      <div
        className={cn(
          'mt-3 flex min-w-0 items-start gap-2 text-sm',
          degraded && 'text-fg-muted opacity-60'
        )}
      >
        <span className="min-w-0 flex-1 break-words">{nowLine(scope)}</span>
        {!terminal && started != null ? (
          <time
            dateTime={new Date(started * 1000).toISOString()}
            className="text-fg-muted shrink-0 text-xs tabular-nums"
          >
            {formatDuration(Math.max(0, now - started))}
          </time>
        ) : null}
      </div>
      {degraded && scope.signal?.lastSeenAt != null ? (
        <p className="text-warn mt-1 text-xs">
          Last seen {formatRelativeTime(scope.signal.lastSeenAt, now)}
        </p>
      ) : null}
      {lead && !(expanded && executions.length > 1) ? (
        <div className="mt-3">
          <ExecutionIdentity execution={lead} />
        </div>
      ) : null}
      <TaskProgress scope={scope} expanded={expanded} />
      {work ? <DevelopmentLink work={work} expanded={expanded} /> : null}
      {scope.lifecycle?.contested ? (
        <p className="text-warn mt-2 text-xs">Multiple agents on this Issue</p>
      ) : null}
      {expanded ? (
        <div id={id} className="border-line mt-3 space-y-4 border-t pt-3">
          {scope.progress.verification &&
          scope.progress.verification.passed +
            scope.progress.verification.failed +
            scope.progress.verification.pending >
            0 ? (
            <section>
              <h4 className="text-fg text-sm font-medium">Verification</h4>
              <p className="text-fg-muted mt-1 text-xs">
                {scope.progress.verification.passed} passed,{' '}
                {scope.progress.verification.pending} pending,{' '}
                {scope.progress.verification.failed} failed
              </p>
            </section>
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
          {executions.length > 1 ? (
            <ExecutionList executions={executions} now={now} />
          ) : null}
        </div>
      ) : null}
      <footer className="border-line mt-3 flex min-w-0 items-center justify-between gap-1 border-t pt-1">
        <nav
          aria-label="Delivery links"
          className="flex min-w-0 items-center gap-1"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-label={`Open ${link.label === 'Issue' ? 'current Issue' : link.label}`}
              className="text-fg-muted flex min-h-11 min-w-11 items-center justify-center rounded px-1 text-xs hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setExpansion({ runKey, expanded: !expanded })}
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${scope.scope.title}`}
          className="focus-visible:outline-info flex size-11 shrink-0 items-center justify-center rounded focus-visible:outline-2"
        >
          <ChevronDown
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none',
              expanded && 'rotate-180'
            )}
          />
        </button>
      </footer>
    </article>
  )
}
