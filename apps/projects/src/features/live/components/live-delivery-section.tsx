'use client'

import Link from 'next/link'
import type { ActiveDeliveryScope } from '@876/projects/contracts'
import { LiveScopeCard } from './live-scope-card'
import { homeLiveScopes } from '../visible-scopes'

export function LiveDeliverySection({
  scopes,
  now,
  failed = false,
  includeAttention = false,
  announcement = '',
}: {
  scopes: ActiveDeliveryScope[]
  now: number
  failed?: boolean
  includeAttention?: boolean
  announcement?: string
}) {
  const primary = scopes.filter(
    (scope) => scope.lifecycle?.state !== 'needs-attention'
  )
  const visible = includeAttention ? primary : homeLiveScopes(scopes)
  const attention = includeAttention
    ? scopes.filter((scope) => scope.lifecycle?.state === 'needs-attention')
    : []
  const liveCount = visible.filter(
    (scope) => scope.lifecycle?.state === 'live'
  ).length
  const agents = visible.reduce(
    (sum, scope) => sum + scope.presence.liveAgentCount,
    0
  )
  const render = (items: ActiveDeliveryScope[]) => (
    <div className="space-y-3">
      {items.map((scope) => (
        <LiveScopeCard
          key={`${scope.scope.kind}:${scope.scope.id}`}
          scope={scope}
          now={now}
        />
      ))}
    </div>
  )
  return (
    <section className="min-w-0 lg:col-span-7" aria-label="Live delivery">
      <p aria-live="polite" className="sr-only">{announcement}</p>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-fg text-[15px] font-medium">Live delivery</h2>
        <span className="text-fg-muted text-xs">
          {liveCount
            ? `${liveCount} scopes · ${agents} agents`
            : 'Nothing live'}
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
      {failed ? (
        <p role="status" className="text-warn mb-3 text-xs">
          Couldn’t refresh. Retrying.
        </p>
      ) : null}
      {visible.length ? (
        includeAttention ? <div className="space-y-6">{[
          { title: 'Live now', states: ['live'] },
          { title: 'Verifying', states: ['verifying'] },
          { title: 'Handoff and waiting', states: ['handoff', 'waiting'] },
          { title: 'Blocked and paused', states: ['blocked', 'paused'] },
          { title: 'Recently completed and failed', states: ['completed-recently', 'failed-recently'] },
        ].map((group) => {
          const items = visible.filter((scope) => group.states.includes(scope.lifecycle?.state ?? ''))
          return items.length ? <section key={group.title} aria-label={group.title}><h3 className="text-fg-muted mb-3 text-sm">{group.title}</h3>{render(items)}</section> : null
        })}</div> : render(visible)
      ) : (
        <div className="border-line bg-surface-1 rounded-xl border p-4">
          <p className="text-fg text-sm">Nothing is running right now.</p>
          <p className="text-fg-muted mt-2 text-xs leading-5">
            Delivery work appears here when an agent starts, and stays for a few
            minutes after it finishes.
          </p>
          <Link
            className="text-fg flex min-h-11 items-center text-sm"
            href="/delivery/live"
          >
            See recent delivery →
          </Link>
        </div>
      )}
      {includeAttention ? (
        <section className="mt-6 space-y-4" aria-label="Needs attention">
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
        </section>
      ) : null}
    </section>
  )
}
