'use client'

import Link from 'next/link'
import { useEffect, useEffectEvent, useState } from 'react'
import {
  completedScopeSchema,
  type CompletedScope,
  type RecentlyCompleted,
} from '@876/projects/contracts'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { buttonVariants } from '@/design-system/primitives/button'
import {
  defaultCompletedScope,
  RecentlyCompletedTabs,
  useCompletedViewPreference,
} from '@/features/home/recently-completed-tabs'
import { issuesHref } from '@/features/projects/issues/issue-links'
import { request } from '@/lib/client/request'
import { cn } from '@/lib/utils'
import { RecentlyCompletedRow } from './recently-completed-row'
import { Spinner } from '@/components/ui/components/spinner'

function plural(count: number, noun: string) {
  return `${count} ${count === 1 ? noun : `${noun}s`}`
}

export function RecentlyCompletedCard({
  initial,
  now,
}: {
  initial: RecentlyCompleted
  now: number
}) {
  const [scope, setScope] = useState<CompletedScope>(initial.scope)
  const [fetched, setFetched] = useState<{
    value: RecentlyCompleted
    from: RecentlyCompleted
  } | null>(null)
  const snapshot =
    fetched &&
    (fetched.from === initial || fetched.value.scope !== initial.scope)
      ? fetched.value
      : initial
  const [failure, setFailure] = useState<{
    scope: CompletedScope
    message: string
  } | null>(null)
  const [retry, setRetry] = useState(0)
  const error = failure?.scope === scope ? failure.message : null
  const pending = snapshot.scope !== scope && !error

  // The URL's view, ignoring one this viewer cannot pick.
  function scopeInUrl() {
    const value = completedScopeSchema.safeParse(
      new URL(window.location.href).searchParams.get('completed')
    )
    if (!value.success) return undefined
    return [...initial.scopes, ...snapshot.scopes].find(
      (option) => option.value === value.data
    )?.value
  }

  const views = useCompletedViewPreference(
    initial.scopes.length > 0,
    (stored) => {
      if (scopeInUrl()) return
      const next = defaultCompletedScope(initial.scopes, stored)
      if (!next || next === scope) return
      // Kept in the URL so a server refresh reads the same view.
      const url = new URL(window.location.href)
      url.searchParams.set('completed', next)
      window.history.replaceState(null, '', url)
      setScope(next)
    }
  )

  const synchronize = useEffectEvent(() => {
    setFailure(null)
    setScope(
      scopeInUrl() ??
        defaultCompletedScope(initial.scopes, views.preference) ??
        initial.scope
    )
  })

  useEffect(() => {
    const onPopState = () => synchronize()
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (scope === snapshot.scope) return
    const controller = new AbortController()
    const fail = (message: string) => {
      if (!controller.signal.aborted) setFailure({ scope, message })
    }
    void request<RecentlyCompleted>(
      `/api/home/recently-completed?completed=${encodeURIComponent(scope)}`,
      {
        signal: controller.signal,
        cache: 'no-store',
      }
    )
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.error) return fail(result.error.message)
        if (result.data.scope !== scope)
          return fail('The requested view could not be loaded.')
        setFetched({ value: result.data, from: initial })
      })
      .catch(() => fail('Try loading the view again.'))
    return () => controller.abort()
  }, [scope, snapshot.scope, retry, initial])

  function choose(next: CompletedScope) {
    if (next === scope) return
    const url = new URL(window.location.href)
    url.searchParams.set('completed', next)
    window.history.pushState(null, '', url)
    setFailure(null)
    setScope(next)
  }

  // Rows the last snapshot of this view did not have. Switching view or first
  // load is not an arrival.
  const [seen, setSeen] = useState({
    snapshot,
    arrived: new Set<string>(),
  })
  if (seen.snapshot !== snapshot) {
    const before = new Set(seen.snapshot.rows.map((row) => row.key))
    setSeen({
      snapshot,
      arrived: new Set(
        seen.snapshot.scope === snapshot.scope
          ? snapshot.rows
              .map((row) => row.key)
              .filter((key) => !before.has(key))
          : []
      ),
    })
  }

  const { rows, counts } = snapshot
  const period =
    snapshot.windowSeconds === 604800 ? 'last 7 days' : 'last 24 hours'
  // Issues, goals and releases are listed side by side, never added together.
  const highlights = [
    ...(counts.goals ? [plural(counts.goals, 'goal')] : []),
    ...(counts.releases ? [plural(counts.releases, 'release')] : []),
  ]
  const lead = counts.issues
    ? `${plural(counts.issues, 'issue')} completed in the ${period}`
    : highlights.length
      ? `Completed in the ${period}`
      : `Nothing completed in the ${period}`
  // The line wraps only between parts, and each dot stays with what follows it.
  const countLabel = [lead, ...highlights]
    .map((part) => part.replaceAll(' ', '\u00a0'))
    .join(' ·\u00a0')

  const shownView = snapshot.scopes.find(
    (option) => option.value === snapshot.scope
  )
  const emptyTitle =
    snapshot.scope === 'mine'
      ? `Nothing of yours in the ${period}`
      : snapshot.scope.startsWith('team:') && shownView
        ? `Nothing completed by ${shownView.label} in the ${period}`
        : 'Nothing completed yet'
  // Where an empty "Mine" points: a team, else "For you", else "Everyone".
  const elsewhere =
    snapshot.scope === 'mine'
      ? (snapshot.scopes.find(
          (option) =>
            option.placement === 'tab' && option.value.startsWith('team:')
        ) ??
        snapshot.scopes.find((option) => option.value === 'for-you') ??
        snapshot.scopes.find((option) => option.value === 'everyone'))
      : undefined

  return (
    <Section>
      <SectionHeader
        title="Recently completed"
        action={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <RecentlyCompletedTabs
              options={snapshot.scopes}
              selected={scope}
              preference={views.preference}
              pending={views.pending}
              onChoose={choose}
              onUpdate={views.update}
            />
          </div>
        }
      />
      <p className="text-fg-muted text-sm" aria-live="polite">
        {countLabel}
      </p>
      {pending ? (
        <p className="text-fg-muted text-xs">
          <Spinner aria-label="Loading view" />
        </p>
      ) : null}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Recently completed could not be loaded"
        >
          {error}
          <button
            type="button"
            className="ml-2 underline"
            onClick={() => {
              setFailure(null)
              setRetry((value) => value + 1)
            }}
          >
            Try again
          </button>
        </Callout>
      ) : null}
      <Card aria-busy={pending}>
        <CardContent className={rows.length ? 'p-2 sm:p-2.5' : undefined}>
          {rows.length ? (
            <ul className="divide-line/60 min-w-0 divide-y">
              {rows.slice(0, 5).map((row) => (
                <RecentlyCompletedRow
                  key={row.key}
                  row={row}
                  now={now}
                  arrived={seen.arrived.has(row.key)}
                />
              ))}
            </ul>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{emptyTitle}</EmptyTitle>
              </EmptyHeader>
              {elsewhere ? (
                <button
                  type="button"
                  onClick={() => choose(elsewhere.value)}
                  className={cn(
                    buttonVariants({ variant: 'secondary', size: 'sm' }),
                    'h-11'
                  )}
                >
                  View {elsewhere.label}
                </button>
              ) : null}
            </Empty>
          )}
          <div className="border-line/60 mt-1 border-t px-3 pt-2.5 pb-1">
            <Link
              href={issuesHref('completed')}
              className="text-small text-fg-body font-medium hover:underline"
            >
              View completed activity
            </Link>
          </div>
        </CardContent>
      </Card>
    </Section>
  )
}
