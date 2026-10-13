'use client'

import Link from 'next/link'
import { cn } from '@876/core/utils'
import type {
  ActiveDeliveryScope,
  ActiveDeliveryWork,
} from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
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
}: {
  scopes: ActiveDeliveryScope[]
  now: number
  failed?: boolean
  includeAttention?: boolean
  announcement?: string
  variant?: 'cards' | 'embedded'
}) {
  const primary = scopes.filter(
    (scope) => scope.lifecycle?.state !== 'needs-attention'
  )
  const visible = includeAttention ? primary : homeLiveScopes(scopes)
  const attention = includeAttention
    ? scopes.filter((scope) => scope.lifecycle?.state === 'needs-attention')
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
        <LiveScopeCard scope={scope} work={work} now={now} variant="embedded" />
      </li>
    ) : (
      <LiveScopeCard key={key} scope={scope} work={work} now={now} />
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
      <h2 className="text-fg text-[15px] font-semibold">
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
  const empty = (
    <div
      className={cn(
        !embedded && 'border-line bg-surface rounded-xl border p-4'
      )}
    >
      <p className="text-fg text-sm">Nothing is running right now.</p>
      <p className="text-fg-muted mt-2 text-xs leading-5">
        Delivery work appears here when an agent starts, and stays for a few
        hours after it finishes.
      </p>
      <Link
        className="text-fg flex min-h-11 items-center text-sm"
        href="/delivery/live"
      >
        See recent delivery →
      </Link>
    </div>
  )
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
          {failed ? (
            <p role="status" className="text-warn mb-3 text-xs">
              Couldn’t refresh. Retrying.
            </p>
          ) : null}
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
      {failed ? (
        <p role="status" className="text-warn mb-3 text-xs">
          Couldn’t refresh. Retrying.
        </p>
      ) : null}
      {visible.length ? (
        includeAttention ? (
          <div className="space-y-6">
            {[
              { title: 'Live now', states: ['live'] },
              { title: 'Verifying', states: ['verifying'] },
              { title: 'Idle and waiting', states: ['handoff', 'waiting'] },
              { title: 'Blocked and paused', states: ['blocked', 'paused'] },
              {
                title: 'Recently completed and failed',
                states: ['completed-recently', 'failed-recently'],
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
      {includeAttention ? (
        <details className="mt-6 space-y-4" aria-label="Needs attention">
          <summary className="text-fg-muted min-h-11 cursor-pointer py-3 text-sm">
            Older work needing attention ({attention.length})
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
          {!attention.length ? (
            <p className="text-fg-muted text-sm">No stalled delivery work.</p>
          ) : null}
        </details>
      ) : null}
    </section>
  )
}
