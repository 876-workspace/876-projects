import {
  ACTIVITY_FILTERS,
  type ActivityFilter,
} from '@876/projects/activity-kinds'

/** The query parameters every history reads from its page URL. */
export type ActivityParams = {
  kind: ActivityFilter
  actor?: string
  cursor?: string
  /** The `c_` parameters: the list the record was opened from. */
  context?: Readonly<Record<string, string>>
}

type SearchValues = Readonly<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined
}

export function parseActivityParams(values: SearchValues): ActivityParams {
  const kind = first(values.activity)
  const context = Object.entries(values).flatMap(([name, value]) => {
    // An empty value still says something: the list was sorted by nothing.
    const one = Array.isArray(value) ? value[0] : value
    return name.startsWith('c_') && one !== undefined ? [[name, one]] : []
  })
  return {
    kind: ACTIVITY_FILTERS.find((filter) => filter === kind) ?? 'all',
    actor: first(values.actor),
    cursor: first(values.activityCursor),
    ...(context.length ? { context: Object.fromEntries(context) } : {}),
  }
}

/**
 * The page at `href` with these history parameters. Parameters already on the
 * page, such as a section, stay; a change of filter or actor starts again at
 * the newest entry.
 */
export function activityHref(
  href: string,
  { kind, actor, cursor, context = {} }: ActivityParams
): string {
  const [path, existing = ''] = href.split('?')
  const search = new URLSearchParams(existing)
  if (kind !== 'all') search.set('activity', kind)
  if (actor) search.set('actor', actor)
  if (cursor) search.set('activityCursor', cursor)
  for (const [name, value] of Object.entries(context)) search.set(name, value)
  return search.size ? `${path}?${search}` : path!
}
