'use client'

import Link from 'next/link'
import { useEffect, useEffectEvent, useId, useState } from 'react'
import {
  completedScopeSchema,
  type CompletedScope,
  type RecentlyCompleted,
} from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { ModelName } from '@/ai/catalog/model-name'
import { Section, SectionHeader } from '@/components/patterns/section'
import { CheckCircle2 } from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { buttonVariants } from '@/design-system/primitives/button'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import {
  defaultCompletedScope,
  RecentlyCompletedTabs,
  useCompletedViewPreference,
} from '@/features/home/recently-completed-tabs'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { request } from '@/lib/client/request'
import { cn } from '@/lib/utils'

type Row = RecentlyCompleted['rows'][number]
type Issue = Row['issues'][number]

function ActorMark({ actor }: { actor: NonNullable<Row['actor']> }) {
  if (actor.kind === 'person')
    return (
      <span
        role="img"
        aria-label={actor.name}
        title={actor.name}
        className="inline-flex shrink-0"
      >
        <Avatar className="size-[18px]">
          {actor.avatar ? <AvatarImage alt="" src={actor.avatar} /> : null}
          <AvatarFallback aria-hidden="true" className="text-[0.5rem]">
            {actor.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((word) => word[0])
              .join('')
              .toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </span>
    )
  return (
    <ModelName
      modelKey={actor.model.key}
      name={actor.model.name}
      showEffort={false}
      size={14}
      afterIcon={
        actor.harness ? (
          <HarnessMark
            iconKey={
              resolveAiIdentity({ harness: actor.harness.key }).harness.iconKey
            }
            name={actor.harness.name}
          />
        ) : null
      }
    />
  )
}

function IssueLink({ issue }: { issue: Issue }) {
  return (
    <Link
      href={`/issues/${encodeURIComponent(issue.identifier)}`}
      className="text-fg hover:underline line-clamp-2 min-w-0 text-sm leading-snug font-semibold break-words"
    >
      {issue.title}
    </Link>
  )
}

/** Group rows keep their identity (and open state) when newer closes join. */
function rowKey({ kind, actor, project, issues }: Row): string {
  if (kind === 'issue' || !actor || !project) return issues[0]?.id ?? ''
  return JSON.stringify([
    project.id,
    ...(actor.kind === 'person'
      ? [actor.kind, actor.userId]
      : [actor.kind, actor.model.key, actor.harness?.key ?? null]),
  ])
}

function ClosedRow({ row, now }: { row: Row; now: number }) {
  const [open, setOpen] = useState(false)
  const expandedId = useId()
  const first = row.issues[0]
  if (!first) return null
  const who =
    row.actor?.kind === 'agent' ? row.actor.model.name : row.actor?.name
  const iso = new Date(row.completedAt * 1000).toISOString()

  return (
    <li className="min-w-0 px-3 py-2.5">
      <div className="flex min-w-0 items-start gap-2">
        <CheckCircle2
          aria-hidden
          className="text-good mt-0.5 size-4 shrink-0"
        />
        <div className="min-w-0 flex-1">
          {row.kind === 'group' ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={expandedId}
              onClick={() => setOpen((value) => !value)}
              className="text-fg hover:underline block w-full text-left text-sm leading-snug font-semibold break-words"
            >
              {`${who ?? 'Unknown closer'} closed ${row.count} issues${row.project ? ` in ${row.project.name}` : ''}`}
            </button>
          ) : (
            <IssueLink issue={first} />
          )}
          <div className="text-fg-muted mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
            {row.kind === 'issue' ? (
              <span className="font-mono">{first.identifier}</span>
            ) : null}
            {row.kind === 'issue' && row.project ? (
              <span className="truncate">{row.project.name}</span>
            ) : null}
            {row.actor ? <ActorMark actor={row.actor} /> : null}
          </div>
        </div>
        <time
          dateTime={iso}
          title={iso}
          className="text-fg-muted shrink-0 text-xs tabular-nums"
        >
          {formatCompactRelativeTime(row.completedAt, now)}
        </time>
      </div>
      {row.kind === 'group' ? (
        <ul
          id={expandedId}
          hidden={!open}
          className="mt-2 min-w-0 space-y-2 pl-6"
        >
          {row.issues.map((issue) => (
            <li key={issue.id}>
              <IssueLink issue={issue} />
              <span className="text-fg-muted font-mono text-xs">
                {issue.identifier}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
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

  const { rows, counts } = snapshot
  const countLabel =
    counts.total === 0
      ? 'Nothing closed in the last 24 hours'
      : `${counts.total} closed in the last 24 hours · ${counts.agents} by agents`

  const shownView = snapshot.scopes.find(
    (option) => option.value === snapshot.scope
  )
  const emptyTitle =
    snapshot.scope === 'mine'
      ? 'Nothing of yours in the last 24 hours'
      : snapshot.scope.startsWith('team:') && shownView
        ? `Nothing completed by ${shownView.label} in the last 24 hours`
        : 'No recently closed issues'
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
    <Section className="lg:col-span-5">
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
            <Link
              href="/issues?status=completed"
              className="text-small text-fg-body font-medium hover:underline"
            >
              See all
            </Link>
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
                <ClosedRow key={rowKey(row)} row={row} now={now} />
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
        </CardContent>
      </Card>
    </Section>
  )
}
