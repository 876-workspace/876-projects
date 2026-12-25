import {
  ACTIVITY_FILTERS,
  type ActivityFilter,
} from '@876/projects/activity-kinds'

/** The three query parameters every history reads from its page URL. */
export type ActivityParams = {
  kind: ActivityFilter
  actor?: string
  cursor?: string
}

type SearchValues = Readonly<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined
}

export function parseActivityParams(values: SearchValues): ActivityParams {
  const kind = first(values.activity)
  return {
    kind: ACTIVITY_FILTERS.find((filter) => filter === kind) ?? 'all',
    actor: first(values.actor),
    cursor: first(values.activityCursor),
  }
}

/**
 * The page at `href` with these history parameters. Parameters already on the
 * page, such as a section, stay; a change of filter or actor starts again at
 * the newest entry.
 */
export function activityHref(
  href: string,
  { kind, actor, cursor }: ActivityParams
): string {
  const [path, existing = ''] = href.split('?')
  const search = new URLSearchParams(existing)
  if (kind !== 'all') search.set('activity', kind)
  if (actor) search.set('actor', actor)
  if (cursor) search.set('activityCursor', cursor)
  return search.size ? `${path}?${search}` : path!
}
