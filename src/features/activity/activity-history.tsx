import Link from 'next/link'
import { ACTIVITY_FILTERS } from '@876/projects/activity-kinds'

import {
  ActivityTimeline,
  ActivityViewTabs,
  ActorFilterSelect,
  type ActivityEntry,
} from '@/components/ui/activity'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

import { activityHref, type ActivityParams } from './activity-params'

const FILTER_LABELS = {
  all: 'All',
  comments: 'Comments',
  changes: 'Changes',
  agents: 'Agents',
} as const

/**
 * A record's whole history: the filters, a page of entries and the way to the
 * older ones. Filters are links and a GET form, so the API does the narrowing.
 */
export function ActivityHistory({
  href,
  params,
  entries,
  nextCursor,
  people = [],
  error,
}: {
  /** The page showing the history, with any parameters it must keep. */
  href: string
  params: ActivityParams
  entries: readonly ActivityEntry[]
  nextCursor: string | null
  people?: readonly { userId: string; label: string }[]
  error?: string | null
}) {
  const [path, existing = ''] = href.split('?')
  const kept = new URLSearchParams(existing)
  if (params.kind !== 'all') kept.set('activity', params.kind)
  for (const [name, value] of Object.entries(params.context ?? {}))
    kept.set(name, value)
  const filtered = params.kind !== 'all' || Boolean(params.actor)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ActivityViewTabs
          aria-label="Activity filters"
          tabs={ACTIVITY_FILTERS.map((kind) => ({
            key: kind,
            label: FILTER_LABELS[kind],
            href: activityHref(href, { ...params, kind, cursor: undefined }),
            active: kind === params.kind,
          }))}
        />
        <form
          method="get"
          action={path}
          aria-label="Filter by person"
          className="flex items-center gap-2"
        >
          {[...kept].map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <ActorFilterSelect
            key={params.actor ?? ''}
            defaultValue={params.actor ?? ''}
            actors={people.map((person) => ({
              value: person.userId,
              label: person.label,
            }))}
          />
          <Button type="submit" size="sm" variant="outline">
            Apply
          </Button>
        </form>
      </div>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Activity could not be loaded"
        >
          {error}
        </Callout>
      ) : (
        <ActivityTimeline
          entries={entries}
          hasMore={nextCursor !== null}
          nextHref={
            nextCursor
              ? activityHref(href, { ...params, cursor: nextCursor })
              : undefined
          }
          {...(filtered
            ? {
                emptyMessage: 'No matching activity',
                emptyDescription: 'Try another filter or person.',
              }
            : {})}
        />
      )}
      {params.cursor ? (
        <Link
          className="text-info text-sm hover:underline"
          href={activityHref(href, { ...params, cursor: undefined })}
        >
          Latest activity
        </Link>
      ) : null}
    </div>
  )
}
