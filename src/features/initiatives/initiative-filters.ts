import type {
  Initiative,
  InitiativeRollup,
  ListInitiativesQuery,
  SavedView,
} from '@876/projects/contracts'

import {
  HEALTH_RANK,
  PRIORITY_RANK,
  STATUS_LABEL,
  HEALTH_LABEL,
  PRIORITY_LABEL,
} from './initiative-display'

export const GROUP_OPTIONS = [
  { value: 'none', label: 'No grouping' },
  { value: 'status', label: 'Status' },
  { value: 'health', label: 'Health' },
  { value: 'owner', label: 'Owner' },
  { value: 'team', label: 'Lead Team' },
  { value: 'priority', label: 'Priority' },
] as const
export type InitiativeGroup = (typeof GROUP_OPTIONS)[number]['value']

export const SORT_OPTIONS = [
  { value: 'priority', label: 'Priority' },
  { value: 'target', label: 'Target date' },
  { value: 'health', label: 'Health' },
  { value: 'progress', label: 'Progress' },
  { value: 'updated', label: 'Recently updated' },
] as const
export type InitiativeSort = (typeof SORT_OPTIONS)[number]['value']

export const TARGET_OPTIONS = [
  { value: 'any', label: 'Any target date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'next-30', label: 'Next 30 days' },
  { value: 'next-90', label: 'Next 90 days' },
] as const

export type InitiativeFilters = {
  status: string[]
  health: string[]
  priority: string[]
  owner: string[]
  team: string[]
  label: string | null
  project: string | null
  /** `none` is root Initiatives only. */
  parent: string | null
  target: string
  q: string
}

export type InitiativeView = {
  id: string
  label: string
  filters: Partial<InitiativeFilters>
  group?: InitiativeGroup
  sort?: InitiativeSort
  saved: boolean
}

export const DEFAULT_VIEWS: readonly InitiativeView[] = [
  {
    id: 'active',
    label: 'Active',
    filters: { status: ['active'] },
    saved: false,
  },
  {
    id: 'at-risk',
    label: 'At risk',
    filters: { health: ['at-risk'] },
    saved: false,
  },
  {
    id: 'off-track',
    label: 'Off track',
    filters: { health: ['off-track'] },
    saved: false,
  },
  {
    id: 'planned',
    label: 'Planned',
    filters: { status: ['planned'] },
    saved: false,
  },
  {
    id: 'completed',
    label: 'Completed',
    filters: { status: ['completed'] },
    saved: false,
  },
  {
    id: 'mine',
    label: 'Owned by me',
    filters: { owner: ['me'] },
    saved: false,
  },
]

export const EMPTY_FILTERS: InitiativeFilters = {
  status: [],
  health: [],
  priority: [],
  owner: [],
  team: [],
  label: null,
  project: null,
  parent: null,
  target: 'any',
  q: '',
}

type Params = Readonly<Record<string, string | string[] | undefined>>

function one(params: Params, key: string): string | undefined {
  const value = params[key]
  return (Array.isArray(value) ? value[0] : value) || undefined
}

function oneOf<T extends string>(
  value: string | undefined,
  options: readonly { value: T }[]
): T | undefined {
  return options.find((option) => option.value === value)?.value
}

/** Turns a Saved View into a tab. Unknown filter keys are ignored. */
export function savedViewToView(view: SavedView): InitiativeView {
  const filters = (view.filters ?? {}) as Record<string, unknown>
  const list = (key: string) =>
    Array.isArray(filters[key])
      ? (filters[key] as unknown[]).filter(
          (item): item is string => typeof item === 'string'
        )
      : undefined
  const team = list('leadTeamId') ?? list('teamId')
  return {
    id: `sv-${view.id}`,
    label: view.name,
    saved: true,
    group: oneOf(view.display?.groupBy, GROUP_OPTIONS),
    sort: oneOf(view.display?.orderBy, SORT_OPTIONS),
    filters: {
      ...(list('status') ? { status: list('status') } : {}),
      ...(list('health') ? { health: list('health') } : {}),
      ...(list('priority') ? { priority: list('priority') } : {}),
      ...(list('ownerUserId') ? { owner: list('ownerUserId') } : {}),
      ...(team ? { team } : {}),
      ...(list('labelId')?.[0] ? { label: list('labelId')![0] } : {}),
      ...(typeof filters.q === 'string' ? { q: filters.q } : {}),
    },
  }
}

export type ResolvedList = {
  view: InitiativeView
  filters: InitiativeFilters
  group: InitiativeGroup
  sort: InitiativeSort
}

/**
 * A tab supplies the starting filters; a URL param overrides one of them, and
 * `all` clears it. "me" in a view means the signed-in person.
 */
export function resolveList(
  params: Params,
  views: readonly InitiativeView[],
  userId: string
): ResolvedList {
  const view =
    views.find((item) => item.id === one(params, 'view')) ?? views[0]!
  const base: InitiativeFilters = { ...EMPTY_FILTERS, ...view.filters }
  const multi = (key: keyof InitiativeFilters, param: string) => {
    const value = one(params, param)
    if (value === undefined) return base[key] as string[]
    return value === 'all' ? [] : [value]
  }
  const filters: InitiativeFilters = {
    status: multi('status', 'status'),
    health: multi('health', 'health'),
    priority: multi('priority', 'priority'),
    owner: multi('owner', 'owner').map((id) => (id === 'me' ? userId : id)),
    team: multi('team', 'team'),
    label: pick(params, 'label', base.label),
    project: pick(params, 'project', base.project),
    parent: pick(params, 'parent', base.parent),
    target: oneOf(one(params, 'target'), TARGET_OPTIONS) ?? 'any',
    q: one(params, 'q') ?? base.q,
  }
  return {
    view,
    filters,
    group: oneOf(one(params, 'group'), GROUP_OPTIONS) ?? view.group ?? 'none',
    sort: oneOf(one(params, 'sort'), SORT_OPTIONS) ?? view.sort ?? 'priority',
  }
}

function pick(params: Params, key: string, fallback: string | null) {
  const value = one(params, key)
  if (value === undefined) return fallback
  return value === 'all' ? null : value
}

const DAY = 86_400

/** What the list endpoint can filter on; a single value goes to the server. */
export function toServerQuery(
  filters: InitiativeFilters,
  now: number
): ListInitiativesQuery {
  const single = <T extends string>(values: string[]) =>
    values.length === 1 ? (values[0] as T) : undefined
  const query: ListInitiativesQuery = {
    status: single(filters.status),
    health: single(filters.health),
    priority: single(filters.priority),
    ownerUserId: single(filters.owner),
    leadTeamId: single(filters.team),
    labelId: filters.label ?? undefined,
    projectId: filters.project ?? undefined,
    parentInitiativeId: filters.parent ?? undefined,
    q: filters.q || undefined,
  }
  if (filters.target === 'overdue') query.targetDateTo = now - 1
  if (filters.target === 'next-30') {
    query.targetDateFrom = now
    query.targetDateTo = now + 30 * DAY
  }
  if (filters.target === 'next-90') {
    query.targetDateFrom = now
    query.targetDateTo = now + 90 * DAY
  }
  return query
}

/** Multi-value view filters are finished here, over the loaded page. */
export function matchesFilters(
  initiative: Initiative,
  filters: InitiativeFilters
): boolean {
  const has = (values: string[], value: string | null) =>
    values.length === 0 || (value !== null && values.includes(value))
  return (
    has(filters.status, initiative.status) &&
    has(filters.health, initiative.health) &&
    has(filters.priority, initiative.priority) &&
    has(filters.owner, initiative.ownerUserId) &&
    has(filters.team, initiative.leadTeamId)
  )
}

export function sortInitiatives(
  items: readonly Initiative[],
  sort: InitiativeSort,
  rollups: ReadonlyMap<string, InitiativeRollup>
): Initiative[] {
  const target = (item: Initiative) => item.targetDate ?? Infinity
  const progress = (item: Initiative) => rollups.get(item.id)?.percentage ?? -1
  const compare = (a: Initiative, b: Initiative) => {
    switch (sort) {
      case 'priority':
        return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      case 'target':
        return target(a) === target(b) ? 0 : target(a) < target(b) ? -1 : 1
      case 'health':
        return HEALTH_RANK[a.health] - HEALTH_RANK[b.health]
      case 'progress':
        return progress(b) - progress(a)
      case 'updated':
        return b.updatedAt - a.updatedAt
    }
  }
  return [...items].sort(
    (a, b) =>
      compare(a, b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  )
}

export type InitiativeGroupBucket = {
  key: string
  label: string
  items: Initiative[]
}

const ORDER = {
  status: ['proposed', 'planned', 'active', 'completed', 'canceled'],
  health: ['off-track', 'at-risk', 'on-track', 'no-signal'],
  priority: ['urgent', 'high', 'medium', 'low', 'none'],
} as const

export function groupInitiatives(
  items: readonly Initiative[],
  group: InitiativeGroup,
  labels: {
    owners: Readonly<Record<string, string>>
    teams: Readonly<Record<string, string>>
  }
): InitiativeGroupBucket[] {
  if (group === 'none')
    return [{ key: 'all', label: 'Initiatives', items: [...items] }]
  const keyOf = (item: Initiative): string =>
    group === 'owner'
      ? (item.ownerUserId ?? 'none')
      : group === 'team'
        ? (item.leadTeamId ?? 'none')
        : item[group]
  const labelOf = (key: string): string => {
    if (group === 'status') return STATUS_LABEL[key as Initiative['status']]
    if (group === 'health') return HEALTH_LABEL[key as Initiative['health']]
    if (group === 'priority')
      return PRIORITY_LABEL[key as Initiative['priority']]
    if (key === 'none') return group === 'owner' ? 'No owner' : 'No lead Team'
    return (group === 'owner' ? labels.owners : labels.teams)[key] ?? 'Unknown'
  }
  const buckets = new Map<string, Initiative[]>()
  for (const item of items) {
    const key = keyOf(item)
    buckets.set(key, [...(buckets.get(key) ?? []), item])
  }
  const fixed: readonly string[] =
    group === 'status' || group === 'health' || group === 'priority'
      ? ORDER[group]
      : []
  return [...buckets.entries()]
    .sort(([a], [b]) => {
      if (fixed.length) return fixed.indexOf(a) - fixed.indexOf(b)
      if (a === 'none') return 1
      if (b === 'none') return -1
      return labelOf(a).localeCompare(labelOf(b))
    })
    .map(([key, bucket]) => ({ key, label: labelOf(key), items: bucket }))
}
