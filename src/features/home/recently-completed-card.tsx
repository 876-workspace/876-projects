'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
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
import { request } from '@/lib/client/request'
import { RecentlyCompletedRow } from './recently-completed-row'

const scopes = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'projects', label: 'My projects' },
  { key: 'mine', label: 'Mine' },
] as const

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

  useEffect(() => {
    const synchronize = () => {
      const value = completedScopeSchema.safeParse(
        new URL(window.location.href).searchParams.get('completed')
      )
      setFailure(null)
      setScope(value.success ? value.data : 'everyone')
    }
    window.addEventListener('popstate', synchronize)
    return () => window.removeEventListener('popstate', synchronize)
  }, [])

  useEffect(() => {
    if (scope === snapshot.scope) return
    const controller = new AbortController()
    const fail = (message: string) => {
      if (!controller.signal.aborted) setFailure({ scope, message })
    }
    void request<RecentlyCompleted>(
      `/api/home/recently-completed?completed=${scope}`,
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

  const { rows, counts } = snapshot
  const countLabel =
    counts.issues === 0
      ? 'Nothing completed in the last 24 hours'
      : `${counts.issues} ${counts.issues === 1 ? 'issue' : 'issues'} completed in the last 24 hours`

  return (
    <Section className="lg:col-span-5">
      <SectionHeader
        title="Recently completed"
        action={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Completed issues scope"
              className="flex min-w-0 flex-wrap gap-1"
            >
              {scopes.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={scope === item.key}
                  onClick={() => choose(item.key)}
                  className={buttonVariants({
                    variant: scope === item.key ? 'secondary' : 'ghost',
                    size: 'sm',
                  })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        }
      />
      <p className="text-fg-muted text-sm" aria-live="polite">
        {countLabel}
      </p>
      {pending ? (
        <p role="status" className="text-fg-muted text-xs">
          Loading view…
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
                <RecentlyCompletedRow key={row.key} row={row} now={now} />
              ))}
            </ul>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nothing completed yet</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
          <div className="border-line/60 mt-1 border-t px-3 pt-2.5 pb-1">
            <Link
              href="/issues?status=completed"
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
