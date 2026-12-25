'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore, type ReactElement } from 'react'

import { AppError } from '../components/app-error'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/empty'
import { Spinner } from '../components/spinner'
import { ClockIcon } from '../icons'
import { cn } from '../lib/utils'
import { ActivityDayHeading } from './activity-day-heading'
import {
  ACTIVITY_LIST_CLASSES,
  markerColumn,
  type RailColumn,
  type RailSegmentProps,
} from './activity-rail'
import {
  ActivityEntryItem,
  railEdge,
  type EntryDisplay,
} from './activity-entry'
import { ActivitySkeleton } from './activity-skeleton'
import { groupByDay } from './group-by-day'
import type { ActivityTimelineProps } from './types'

const MORE_CLASS =
  'text-foreground focus-visible:ring-ring -ml-1 inline-flex items-center gap-2 rounded-sm px-1 py-2.5 text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60 max-sm:min-h-11 sm:py-1'

// The clock behind "Today" and "Yesterday". The server and the hydrating client both read `null`
// (the skeleton), so their first render matches; the client then renders with its own time and
// refreshes it every minute while a timeline is mounted.
const CLOCK_TICK_MS = 60_000
let clientNow: number | null = null

function subscribeToClock(onTick: () => void): () => void {
  clientNow = Date.now()
  const id = window.setInterval(() => {
    clientNow = Date.now()
    onTick()
  }, CLOCK_TICK_MS)
  return () => window.clearInterval(id)
}

function readClock(): number {
  clientNow ??= Date.now()
  return clientNow
}

function readServerClock(): null {
  return null
}

function useActivityClock(): number | null {
  return useSyncExternalStore(subscribeToClock, readClock, readServerClock)
}

function MoreActivity({
  nextHref,
  onLoadMore,
  column,
}: Pick<ActivityTimelineProps, 'nextHref' | 'onLoadMore'> & {
  column: RailColumn
}) {
  const [pending, setPending] = useState(false)
  if (!nextHref && !onLoadMore) return null

  async function load() {
    if (!onLoadMore || pending) return
    setPending(true)
    try {
      await onLoadMore()
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={cn('max-w-3xl', column === 'wide' ? 'ps-12' : 'ps-8')}>
      {nextHref ? (
        <Link href={nextHref} className={MORE_CLASS}>
          Show older activity
        </Link>
      ) : (
        <button
          type="button"
          className={MORE_CLASS}
          disabled={pending}
          aria-busy={pending}
          onClick={() => void load()}
        >
          Show older activity
          {pending ? (
            <Spinner
              aria-hidden="true"
              className="text-muted-foreground size-3.5"
            />
          ) : null}
        </button>
      )}
    </div>
  )
}

/**
 * The shared activity timeline: per entry a tinted disc holding an outline icon (a muted disc with a
 * plain circle for routine events) on one continuous rail; compact and execution rows keep bare
 * 20 px markers. Each entry reads headline, change, detail, facts, then actor and time.
 * It draws no card, border or box; place it directly in the tab or page body.
 */
export function ActivityTimeline({
  entries,
  variant = 'detailed',
  groupByDay: groupEntries = variant === 'detailed',
  state = entries.length === 0 ? 'empty' : 'ready',
  emptyMessage = 'No activity yet',
  emptyDescription = 'Changes will appear here as they happen.',
  hasMore = false,
  nextHref,
  onLoadMore,
  stickyDayHeadings = false,
  now,
  'aria-label': label = 'Activity',
}: ActivityTimelineProps) {
  const clock = useActivityClock()
  const column = markerColumn(variant)

  if (state === 'loading')
    return <ActivitySkeleton label={label} variant={variant} />
  if (state === 'error') {
    return (
      <AppError
        variant="inline"
        error={{
          code: 'activity/unavailable',
          message: 'Activity is unavailable right now.',
        }}
      />
    )
  }
  if (state === 'empty' || entries.length === 0) {
    if (variant === 'compact') {
      return (
        <div className={ACTIVITY_LIST_CLASSES.narrow}>
          <ClockIcon
            aria-hidden="true"
            className="text-muted-foreground size-5"
          />
          <p className="text-muted-foreground text-sm leading-5">
            {emptyMessage}
          </p>
        </div>
      )
    }
    return (
      <Empty
        data-testid="activity-empty"
        className="min-h-[50vh] rounded-none border-0"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ClockIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{emptyMessage}</EmptyTitle>
          <EmptyDescription>{emptyDescription}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const resolvedNow = now ?? clock
  if (resolvedNow === null)
    return <ActivitySkeleton label={label} variant={variant} />

  // Days and times are the viewer's own. This line runs only in the browser:
  // the server and the hydrating client have no clock and drew the skeleton.
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()
  const context = { locale, timeZone, now: resolvedNow }
  const display: EntryDisplay = { variant, grouped: groupEntries, context }

  // Every row draws its own rail piece, so each one needs to know what follows it.
  const groups = groupEntries
    ? groupByDay(entries, context).map((group) => ({
        key: group.key,
        heading: group.heading as string | null,
        entries: group.entries,
      }))
    : [{ key: 'all', heading: null, entries }]

  function renderEntries(
    list: typeof entries,
    nextGroup: (typeof groups)[number] | undefined
  ): ReactElement[] {
    return list.map((entry, index) => {
      const next = list[index + 1]
      const start = railEdge(entry, variant)
      let rail: RailSegmentProps | null = null
      if (next) rail = { start, end: railEdge(next, variant), column }
      else if (nextGroup) rail = { start, end: 'bottom', column }
      else if (hasMore) rail = { start, end: 'fade', column }
      return (
        <ActivityEntryItem
          key={entry.id}
          entry={entry}
          display={display}
          spaced={Boolean(next || nextGroup) || hasMore}
          rail={rail}
        />
      )
    })
  }

  return (
    <div>
      <ol aria-label={label} className={ACTIVITY_LIST_CLASSES[column]}>
        {groups.flatMap((group, index) => [
          group.heading === null ? null : (
            <ActivityDayHeading
              key={`day-${group.key}`}
              heading={group.heading}
              first={index === 0}
              next={railEdge(group.entries[0]!, variant)}
              column={column}
              sticky={stickyDayHeadings}
            />
          ),
          ...renderEntries(group.entries, groups[index + 1]),
        ])}
      </ol>
      {hasMore ? (
        <MoreActivity
          nextHref={nextHref}
          onLoadMore={onLoadMore}
          column={column}
        />
      ) : null}
    </div>
  )
}
