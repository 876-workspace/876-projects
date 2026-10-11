'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import type {
  ActiveDeliveryScope,
  LiveDeliveryState,
} from '@876/projects/contracts'
import { ChevronDown, ArrowRight } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { ExecutionIdentity } from './execution-identity'
import { ExecutionList } from './execution-list'
import { CurrentWorkSummary as WorkSummary } from './current-work-summary'
import { IssueRail } from './issue-rail'
import { formatRelativeTime, formatDuration } from '../relative-time'
import '../live-delivery.css'

const states: Record<
  LiveDeliveryState,
  { label: string; symbol: string; color: string }
> = {
  live: { label: 'Live', symbol: '●', color: 'text-good' },
  verifying: { label: 'Verifying', symbol: '◉', color: 'text-info' },
  handoff: { label: 'Handing off', symbol: '◐', color: 'text-warn' },
  waiting: { label: 'Waiting', symbol: '◐', color: 'text-warn' },
  blocked: { label: 'Blocked', symbol: '■', color: 'text-bad' },
  paused: { label: 'Paused', symbol: 'Ⅱ', color: 'text-fg-muted' },
  'completed-recently': { label: 'Completed', symbol: '✓', color: 'text-good' },
  'failed-recently': { label: 'Failed', symbol: '×', color: 'text-bad' },
  'needs-attention': {
    label: 'Needs attention',
    symbol: '△',
    color: 'text-warn',
  },
}

export function LiveScopeCard({
  scope,
  now,
}: {
  scope: ActiveDeliveryScope
  now: number
}) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const state = states[scope.lifecycle?.state ?? 'waiting']
  const work = scope.currentWork
  const executions = scope.executions ?? [
    ...new Map(
      work
        .flatMap((item) => [
          ...item.activeExecutions,
          ...(item.orchestrator ? [item.orchestrator] : []),
        ])
        .map((execution) => [execution.id, execution])
    ).values(),
  ]
  const lead =
    executions.find(
      (execution) =>
        execution.presence?.state === 'live' &&
        (scope.lifecycle?.state === 'verifying'
          ? execution.role === 'verifier'
          : execution.role === 'orchestrator')
    ) ??
    executions.find((execution) => execution.presence?.state === 'live') ??
    executions.find((execution) => execution.status === 'running') ??
    executions.at(-1)
  const at =
    scope.lifecycle?.state === 'completed-recently'
      ? scope.lifecycle.completedAt
      : scope.lifecycle?.state === 'failed-recently'
        ? scope.lifecycle.failedAt
        : (scope.lifecycle?.lastActivityAt ?? scope.latestActivityAt)
  const verification =
    scope.progress.verification ??
    work.reduce(
      (counts, item) => ({
        passed: counts.passed + item.verification.passed,
        failed: counts.failed + item.verification.failed,
        pending: counts.pending + item.verification.pending,
      }),
      { passed: 0, failed: 0, pending: 0 }
    )
  const links = [
    ...(scope.scope.kind === 'phase'
      ? [{ label: 'Open Phase', href: `/phases/${scope.scope.id}` }]
      : []),
    ...(work[0]
      ? [
          {
            label: 'Open current Issue',
            href: `/issues/${work[0].issue.identifier}`,
          },
        ]
      : []),
    ...(work[0]?.run
      ? [{ label: 'Open Run', href: `/delivery/runs/${work[0].run.id}` }]
      : []),
  ]
  return (
    <article className="live-delivery border-line bg-surface min-w-0 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span
          className={cn('flex items-center gap-2 font-medium', state.color)}
        >
          <span aria-hidden="true">{state.symbol}</span>
          {state.label}
        </span>
        {scope.presence.liveAgentCount > 0 ? (
          <span className="text-fg-muted tabular-nums">
            {scope.presence.liveAgentCount}{' '}
            {scope.presence.liveAgentCount === 1 ? 'agent' : 'agents'}
          </span>
        ) : null}
      </div>
      {scope.phaseBreadcrumb ? (
        <p className="text-fg-muted mt-3 text-xs">
          {scope.phaseBreadcrumb.title}
        </p>
      ) : null}
      <h3 className="text-fg mt-3 line-clamp-2 text-lg leading-6 font-semibold">
        {scope.scope.title}
      </h3>
      <div className="mt-3">
        <IssueRail scope={scope} />
      </div>
      <div className="my-3 space-y-3">
        {work.slice(0, 2).map((item) => (
          <WorkSummary key={item.issue.id} work={item} />
        ))}
      </div>
      {lead ? <ExecutionIdentity execution={lead} /> : null}
      {['completed-recently', 'failed-recently'].includes(
        scope.lifecycle?.state ?? ''
      ) && work[0]?.run?.completionSummary ? (
        <p className="text-fg-muted mt-2 text-sm">
          {work[0].run.completionSummary.slice(0, 150)}
        </p>
      ) : null}
      {scope.presence.quietSince != null ? (
        <p className="text-fg-muted mt-2 text-xs">
          Live, no updates for {formatDuration(now - scope.presence.quietSince)}
        </p>
      ) : null}
      {scope.lifecycle?.contested ? (
        <p className="text-warn mt-2 text-xs">Multiple agents on this Issue</p>
      ) : null}
      {scope.lifecycle?.state === 'waiting' && scope.lifecycle.reason ? (
        <p className="text-fg-muted mt-2 text-xs">{scope.lifecycle.reason}</p>
      ) : null}
      {scope.lifecycle?.state === 'needs-attention' ? (
        <p className="text-fg-muted mt-2 text-xs">{scope.lifecycle.reason}</p>
      ) : null}
      <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
        {at != null ? (
          <time
            dateTime={new Date(at * 1000).toISOString()}
            title={new Date(at * 1000).toUTCString()}
            className="text-fg-muted text-xs tabular-nums"
          >
            {formatRelativeTime(
              at,
              now,
              scope.lifecycle?.state === 'completed-recently'
                ? 'completed'
                : scope.lifecycle?.state === 'failed-recently'
                  ? 'failed'
                  : scope.lifecycle?.state === 'needs-attention'
                    ? 'observed'
                    : 'active'
            )}
          </time>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-controls={id}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${scope.scope.title}`}
          className="focus-visible:outline-info flex size-11 shrink-0 items-center justify-center rounded-md focus-visible:outline-2"
        >
          <ChevronDown
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none',
              expanded && 'rotate-180'
            )}
          />
        </button>
      </div>
      {expanded ? (
        <div id={id} className="border-line mt-1 space-y-4 border-t pt-4">
          <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
            <div className="space-y-4">
              <section>
                <h4 className="text-fg mb-2 text-sm font-medium">
                  Current work
                </h4>
                <div className="space-y-3">
                  {work.map((item) => (
                    <WorkSummary key={item.issue.id} work={item} />
                  ))}
                </div>
              </section>
              {verification.passed +
                verification.pending +
                verification.failed >
              0 ? (
                <section>
                  <h4 className="text-fg text-sm font-medium">Verification</h4>
                  <p className="text-fg-muted mt-1 text-xs">
                    {verification.passed} passed, {verification.pending}{' '}
                    pending, {verification.failed} failed
                  </p>
                </section>
              ) : null}
              {work.some((item) => item.branch) ? (
                <section>
                  <h4 className="text-fg text-sm font-medium">Branch</h4>
                  {work
                    .filter((item) => item.branch)
                    .map((item) => (
                      <p
                        key={item.issue.id}
                        className="text-fg-muted mt-1 font-mono text-xs break-all"
                      >
                        {item.branch}
                      </p>
                    ))}
                </section>
              ) : null}
              {scope.recentEvents?.length ? (
                <section>
                  <h4 className="text-fg text-sm font-medium">
                    Recent activity
                  </h4>
                  {scope.recentEvents.map((event) => (
                    <p key={event.id} className="text-fg-muted mt-1 text-xs">
                      {formatRelativeTime(event.at, now)} — {event.summary}
                    </p>
                  ))}
                </section>
              ) : null}
            </div>
            <div className="space-y-4">
              {work.some((item) => item.briefs.length) ? (
                <section>
                  <h4 className="text-fg mb-2 text-sm font-medium">Briefs</h4>
                  {work
                    .flatMap((item) => item.briefs)
                    .map((brief) => (
                      <div
                        key={brief.id}
                        className="border-line border-l py-2 pl-3"
                      >
                        <p className="text-fg text-sm">{brief.title}</p>
                        <p className="text-fg-muted text-xs">{brief.status}</p>
                        {executions.find(
                          (execution) =>
                            execution.id === brief.assignedExecutionId
                        ) ? (
                          <ExecutionIdentity
                            execution={executions.find(
                              (execution) =>
                                execution.id === brief.assignedExecutionId
                            )!}
                          />
                        ) : null}
                      </div>
                    ))}
                </section>
              ) : null}
              <ExecutionList executions={executions} now={now} />
            </div>
          </div>
          <nav
            aria-label="Delivery links"
            className="border-line border-t pt-2"
          >
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-fg focus-visible:outline-info flex min-h-11 items-center justify-between gap-3 text-sm focus-visible:outline-2"
              >
                {link.label}
                <ArrowRight className="size-4" />
              </Link>
            ))}
            <details>
              <summary className="text-fg-muted min-h-11 cursor-pointer py-3 text-xs">
                More links
              </summary>
              <Link
                className="text-fg flex min-h-11 items-center text-sm"
                href={`/projects/${scope.project.id}`}
              >
                Open Project
              </Link>
              <Link
                className="text-fg flex min-h-11 items-center text-sm"
                href="/delivery"
              >
                Open Delivery
              </Link>
            </details>
          </nav>
        </div>
      ) : null}
    </article>
  )
}
