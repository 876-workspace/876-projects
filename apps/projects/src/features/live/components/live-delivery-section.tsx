'use client'

import Link from 'next/link'
import type {
  LiveFreshness,
  LiveRefreshDiagnostics,
} from '@/types/live-delivery-client'
import {
  LiveDebug,
  LiveRefreshStatus,
  MAX_STALE_RETAIN_SECONDS,
} from './live-refresh-status'
import { cn } from '@876/core/utils'
import { SignalIcon } from '@876/ui/icons'
import type {
  ActiveDeliveryScope,
  ActiveDeliveryWork,
} from '@876/projects/contracts'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { LiveScopeCard } from './live-scope-card'
import { homeLiveScopes } from '../visible-scopes'
import { isExecutionLive, workExecutions } from '../execution-liveness'

export function LiveDeliverySection({
  scopes,
  now,
  failed = false,
  includeAttention = false,
  announcement = '',
  variant = 'cards',
  freshness = failed ? 'error' : 'fresh',
  lastSuccessAt = null,
  authRequired = false,
  retry,
  requestId = 0,
  reason = null,
  lastAttemptAt = null,
  inFlightSince = null,
  failure = null,
  status: responseStatus = null,
}: {
  scopes: ActiveDeliveryScope[]
  now: number
  failed?: boolean
  includeAttention?: boolean
  announcement?: string
  variant?: 'cards' | 'embedded'
  freshness?: LiveFreshness
  lastSuccessAt?: number | null
  authRequired?: boolean
  retry?: () => void
  requestId?: number
  reason?: LiveRefreshDiagnostics['reason']
  lastAttemptAt?: number | null
  inFlightSince?: number | null
  failure?: LiveRefreshDiagnostics['failure']
  status?: number | null
}) {
  const collapsed =
    freshness !== 'fresh' &&
    lastSuccessAt !== null &&
    now - lastSuccessAt > MAX_STALE_RETAIN_SECONDS
  const retained = collapsed ? [] : scopes
  const primary = retained.filter(
    (scope) =>
      !['needs-attention', 'ready-to-finalize'].includes(
        scope.lifecycle?.state ?? ''
      )
  )
  const visible = includeAttention ? primary : homeLiveScopes(retained)
  const attention = includeAttention
    ? retained.filter((scope) =>
        ['needs-attention', 'ready-to-finalize'].includes(
          scope.lifecycle?.state ?? ''
        )
      )
    : []
  const liveExecutions = new Set(
    scopes
      .flatMap((scope) => scope.currentWork.flatMap(workExecutions))
      .filter((execution) => isExecutionLive(execution, now))
      .map((execution) => execution.id)
  )
  const liveRuns = new Set(
    scopes.flatMap((scope) =>
      scope.currentWork
        .filter(
          (work) =>
            work.run &&
            workExecutions(work).some((execution) =>
              isExecutionLive(execution, now)
            )
        )
        .map((work) => work.run!.id)
    )
  )
  // Home owns one section surface with divider-separated embedded runs;
  // the attention-grouped Live page keeps standalone cards.
  const embedded = variant === 'embedded' && !includeAttention
  const card = (
    scope: ActiveDeliveryScope,
    key: string,
    work?: ActiveDeliveryWork
  ) =>
    embedded ? (
      <li key={key}>
        <LiveScopeCard
          scope={scope}
          work={work}
          now={now}
          variant="embedded"
          freshness={freshness}
        />
      </li>
    ) : (
      <LiveScopeCard
        key={key}
        scope={scope}
        work={work}
        now={now}
        freshness={freshness}
      />
    )
  const render = (items: ActiveDeliveryScope[]) => {
    const cards = items.flatMap((scope) =>
      scope.currentWork.length > 1
        ? scope.currentWork.map((work) =>
            card(
              scope,
              `${scope.scope.kind}:${scope.scope.id}:${work.run?.id ?? work.issue.id}`,
              work
            )
          )
        : [card(scope, `${scope.scope.kind}:${scope.scope.id}`)]
    )
    return embedded ? (
      <ul className="divide-line divide-y [&>li:first-child>article]:pt-0">
        {cards}
      </ul>
    ) : (
      <div className="space-y-5">{cards}</div>
    )
  }
  const header = (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-fg text-heading font-medium">
        Live &amp; active work
      </h2>
      <span className="text-fg-muted text-xs">
        {liveExecutions.size} live{' '}
        {liveExecutions.size === 1 ? 'agent' : 'agents'} · {liveRuns.size}{' '}
        {liveRuns.size === 1 ? 'run' : 'runs'}
      </span>
      {!includeAttention ? (
        <Link
          className="text-fg-muted flex min-h-11 items-center text-xs"
          href="/delivery/live"
        >
          See all
        </Link>
      ) : null}
    </div>
  )
  const status = (
    <LiveRefreshStatus
      freshness={freshness}
      lastSuccessAt={lastSuccessAt}
      now={now}
      authRequired={authRequired}
      retry={retry}
      collapsed={collapsed}
    />
  )
  const debug = (
    <LiveDebug
      diagnostics={{
        freshness,
        lastSuccessAt,
        authRequired,
        requestId,
        reason,
        lastAttemptAt,
        inFlightSince,
        failure,
        status: responseStatus,
      }}
      now={now}
    />
  )
  const empty =
    freshness === 'fresh' ? (
      embedded ? (
        <ProjectsEmptyState
          icon={<SignalIcon />}
          title="No runs in flight"
          description="Active runs and agents will appear here in real time."
          action={
            <ProjectsButton href="/delivery/live" variant="ghost" size="sm">
              See recent delivery
            </ProjectsButton>
          }
        />
      ) : (
        <div className="border-line bg-card rounded-xl border p-4">
          <p className="text-fg text-sm">No active Runs or agents right now.</p>
          <Link
            className="text-fg flex min-h-11 items-center text-sm"
            href="/delivery/live"
          >
            See recent delivery →
          </Link>
        </div>
      )
    ) : !collapsed && freshness === 'refreshing' ? (
      <p className="text-fg-muted text-sm">Checking Live status…</p>
    ) : null
  if (embedded) {
    return (
      <ProjectsSection className="lg:col-span-7" aria-label="Live delivery">
        <ProjectsSectionHeader
          title="Live & active work"
          detail={`${liveExecutions.size} live ${liveExecutions.size === 1 ? 'agent' : 'agents'} · ${liveRuns.size} ${liveRuns.size === 1 ? 'run' : 'runs'}`}
          href="/delivery/live"
        />
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
        <ProjectsCard
          padding={false}
          className={cn('px-5 pb-5', visible.length ? 'pt-2' : 'pt-5')}
        >
          {status}
          {debug}
          {visible.length ? render(visible) : empty}
        </ProjectsCard>
      </ProjectsSection>
    )
  }
  return (
    <section className="min-w-0 lg:col-span-7" aria-label="Live delivery">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {header}
      {status}
      {debug}
      {visible.length ? (
        includeAttention ? (
          <div className="space-y-6">
            {[
              { title: 'Live now', states: ['live'] },
              { title: 'Verifying', states: ['verifying'] },
              { title: 'Waiting', states: ['waiting'] },
              { title: 'Blocked and paused', states: ['blocked', 'paused'] },
              {
                title: 'Recently completed and failed',
                states: [
                  'completed-recently',
                  'failed-recently',
                  'interrupted-recently',
                ],
              },
            ].map((group) => {
              const items = visible.filter((scope) =>
                group.states.includes(scope.lifecycle?.state ?? '')
              )
              return items.length ? (
                <section key={group.title} aria-label={group.title}>
                  <h3 className="text-fg-muted mb-3 text-sm">{group.title}</h3>
                  {render(items)}
                </section>
              ) : null
            })}
          </div>
        ) : (
          render(visible)
        )
      ) : (
        empty
      )}
      {includeAttention && !collapsed ? (
        <details className="mt-6 space-y-4" aria-label="Needs attention">
          <summary className="text-fg-muted min-h-11 cursor-pointer py-3 text-sm">
            Needs attention ({attention.length})
          </summary>
          <h2 className="text-fg text-base font-medium">Needs attention</h2>
          {[
            { title: 'Recently stalled', min: 0, max: 86400 },
            { title: 'Stalled', min: 86400, max: 604800 },
            { title: 'Long-stalled', min: 604800, max: Infinity },
          ].map((bucket) => {
            const items = attention.filter((scope) => {
              const age = now - (scope.lifecycle?.lastActivityAt ?? 0)
              return age >= bucket.min && age < bucket.max
            })
            return items.length ? (
              bucket.title === 'Long-stalled' ? (
                <details key={bucket.title}>
                  <summary className="text-fg min-h-11 cursor-pointer py-3 text-sm">
                    {bucket.title} ({items.length})
                  </summary>
                  {render(items)}
                </details>
              ) : (
                <section key={bucket.title}>
                  <h3 className="text-fg-muted mb-3 text-sm">
                    {bucket.title} ({items.length})
                  </h3>
                  {render(items)}
                </section>
              )
            ) : null
          })}
          {!attention.length && freshness === 'fresh' ? (
            <p className="text-fg-muted text-sm">No stalled delivery work.</p>
          ) : null}
        </details>
      ) : null}
    </section>
  )
}
