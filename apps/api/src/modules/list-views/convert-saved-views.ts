/**
 * Turns rows of the older saved views and view preferences into the list view
 * shapes. It only reads its input; `scripts/copy-list-views.ts` does the
 * database work.
 */
import {
  savedViewFilterSchemaFor,
  type InitiativeViewFilter,
  type ProjectViewFilter,
  type SavedPlanViewFilter,
} from '@876/projects/contracts'
import {
  RESOURCE_VIEWS,
  validateDefinition,
  type ViewCondition,
  type ViewDefinition,
  type ViewFilterNode,
  type ViewGroup,
} from '@876/projects/views'
import { viewPreferenceMapSchema } from '@876/projects/preferences'

import {
  issueFilterSchema,
  type IssueFilterCondition,
  type IssueFilterGroup,
} from './stored-issue-filter.js'

/** The subject types that move; reports and dashboards stay where they are. */
export const CONVERTED_SUBJECT_TYPES = [
  'issue',
  'project',
  'initiative',
  'plan',
] as const
type ConvertedSubject = (typeof CONVERTED_SUBJECT_TYPES)[number]

const RESOURCE_BY_SUBJECT: Record<ConvertedSubject, string> = {
  issue: 'projects.issues',
  project: 'projects.projects',
  initiative: 'projects.initiatives',
  plan: 'projects.plans',
}

export type SavedViewSource = {
  id: string
  tenantId: string
  subjectType: string
  scopeType: string
  scopeId: string | null
  name: string
  description: string | null
  filters: unknown
  display: unknown
  visibility: string
  ownerUserId: string
  createdAt: bigint
  updatedAt: bigint
}

export type ConvertedView = {
  id: string
  tenantId: string
  resourceKey: string
  projectId: string | null
  ownerUserId: string
  name: string
  description: string
  definition: ViewDefinition
  visibility: 'private' | 'organization'
  createdAt: bigint
  updatedAt: bigint
}

class Unconvertible extends Error {}

const stop = (reason: string): never => {
  throw new Unconvertible(reason)
}

/** A date as the instant it was stored as, so comparisons keep their meaning. */
const instant = (seconds: unknown) =>
  new Date((seconds as number) * 1000).toISOString()

const PARENT_OPERATORS = {
  has: 'is-not-empty',
  none: 'is-empty',
  is: 'has-any',
  isNot: 'has-none',
} as const

function dateNode(condition: IssueFilterCondition): ViewFilterNode {
  const { field, operator, value } = condition
  switch (operator) {
    case 'isEmpty':
      return { field, operator: 'is-empty' }
    case 'isNotEmpty':
      return { field, operator: 'is-not-empty' }
    case 'is':
    case 'before':
    case 'after':
      return { field, operator, value: instant(value) }
    case 'between':
      return {
        field,
        operator,
        value: (value as number[]).map(instant),
      }
    case 'isNot':
      // Anything before or after the instant, or no date at all.
      return {
        logic: 'or',
        conditions: [
          { field, operator: 'before', value: instant(value) },
          { field, operator: 'after', value: instant(value) },
          { field, operator: 'is-empty' },
        ],
      }
    default:
      return stop(`"${operator}" has no date equivalent.`)
  }
}

const NUMBER_OPERATORS = {
  is: 'equals',
  isNot: 'not-equals',
  gt: 'greater-than',
  lt: 'less-than',
  between: 'between',
  isEmpty: 'is-empty',
  isNotEmpty: 'is-not-empty',
} as const

function issueNode(condition: IssueFilterCondition): ViewFilterNode {
  const { field, operator, value } = condition
  if (field === 'dueDate' || field === 'createdAt' || field === 'updatedAt')
    return dateNode(condition)
  if (field === 'estimate')
    return {
      field,
      operator: NUMBER_OPERATORS[operator as keyof typeof NUMBER_OPERATORS],
      ...(value === undefined
        ? {}
        : { value: value as ViewCondition['value'] }),
    }
  if (field === 'parent') {
    const mapped = PARENT_OPERATORS[operator as keyof typeof PARENT_OPERATORS]
    return {
      field,
      operator: mapped,
      ...(value === undefined ? {} : { value: [value as string] }),
    }
  }
  if (operator === 'isEmpty') return { field, operator: 'is-empty' }
  if (operator === 'isNotEmpty') return { field, operator: 'is-not-empty' }
  if (typeof value === 'boolean') return { field, operator: 'is', value }

  const excluding = operator === 'isNot' || operator === 'isNoneOf'
  const values = Array.isArray(value) ? (value as string[]) : [value as string]
  // Priority is a fixed choice; every other select field points at records.
  const choice = field === 'priority'
  return {
    field,
    operator: excluding
      ? choice
        ? 'is-none-of'
        : 'has-none'
      : choice
        ? 'is-any-of'
        : 'has-any',
    value: values,
  }
}

function issueGroup(group: IssueFilterGroup): ViewGroup | undefined {
  const nodes: ViewFilterNode[] = []
  for (const child of group.children) {
    const node = child.kind === 'group' ? issueGroup(child) : issueNode(child)
    if (node) nodes.push(node)
    // An empty group matches everything, which "or" cannot express here.
    else if (group.op === 'or') stop('An "any of" group holds an empty group.')
  }
  return nodes.length > 0 ? { logic: group.op, conditions: nodes } : undefined
}

const list = (
  field: string,
  operator: 'is-any-of' | 'has-any',
  values: readonly string[] | undefined
): ViewCondition[] =>
  values?.length ? [{ field, operator, value: [...values] }] : []

const flags = (
  filter: Record<string, unknown>,
  fields: readonly string[]
): ViewCondition[] =>
  fields.flatMap((field) =>
    typeof filter[field] === 'boolean'
      ? [{ field, operator: 'is' as const, value: filter[field] as boolean }]
      : []
  )

function targetDates(filter: {
  targetDateFrom?: number
  targetDateTo?: number
}): ViewFilterNode[] {
  const { targetDateFrom: from, targetDateTo: to } = filter
  const field = 'targetDate'
  if (from !== undefined && to !== undefined)
    return [{ field, operator: 'between', value: [instant(from), instant(to)] }]
  const bound = from ?? to
  if (bound === undefined) return []
  // "From" and "to" include the instant itself.
  return [
    {
      logic: 'or',
      conditions: [
        { field, operator: 'is', value: instant(bound) },
        {
          field,
          operator: from !== undefined ? 'after' : 'before',
          value: instant(bound),
        },
      ],
    },
  ]
}

function projectNodes(filter: ProjectViewFilter): ViewFilterNode[] {
  if (filter.q) stop('Its search text has no matching view field.')
  return [
    ...list(
      'status',
      'is-any-of',
      filter.status?.includes('all') ? undefined : filter.status
    ),
    ...list('health', 'is-any-of', filter.health),
    ...list('lead', 'has-any', filter.leadUserId),
    ...list('team', 'has-any', filter.teamId),
    ...list('member', 'has-any', filter.memberUserId),
    ...list('customer', 'has-any', filter.customerId),
    ...targetDates(filter),
    // "Overdue: false" narrowed nothing before, so it is left out.
    ...(filter.overdue
      ? [{ field: 'overdue', operator: 'is' as const, value: true }]
      : []),
    ...(filter.maxUpdateAgeDays === undefined
      ? []
      : [
          {
            field: 'updatedWithinDays',
            operator: 'equals' as const,
            value: filter.maxUpdateAgeDays,
          },
        ]),
    ...flags(filter, [
      'blocked',
      'activeRun',
      'failedRun',
      'verificationPending',
      'docsPending',
    ]),
  ]
}

function initiativeNodes(filter: InitiativeViewFilter): ViewFilterNode[] {
  const teams = [
    ...new Set([...(filter.leadTeamId ?? []), ...(filter.teamId ?? [])]),
  ]
  return [
    ...list('status', 'is-any-of', filter.status),
    ...list('health', 'is-any-of', filter.health),
    ...list('priority', 'is-any-of', filter.priority),
    ...list('owner', 'has-any', filter.ownerUserId),
    ...list('leadTeam', 'has-any', teams),
    ...list('label', 'has-any', filter.labelId),
    ...targetDates(filter),
    ...(filter.q
      ? [{ field: 'name', operator: 'contains' as const, value: filter.q }]
      : []),
  ]
}

function planNodes(filter: SavedPlanViewFilter): ViewFilterNode[] {
  if (filter.q) stop('Its search text has no matching view field.')
  return [
    ...list(
      'status',
      'is-any-of',
      filter.status && filter.status !== 'all' ? [filter.status] : undefined
    ),
    ...list('kind', 'is-any-of', filter.kind ? [filter.kind] : undefined),
    ...list('goal', 'has-any', filter.goalId ? [filter.goalId] : undefined),
  ]
}

function filterOf(
  subject: ConvertedSubject,
  filters: unknown
): ViewGroup | undefined {
  if (subject === 'issue') {
    const issue = issueFilterSchema.safeParse(filters)
    return issue.success
      ? issueGroup(issue.data.root)
      : stop('Its stored filter is not valid.')
  }
  const parsed = savedViewFilterSchemaFor(subject).safeParse(filters)
  if (!parsed.success) stop('Its stored filter is not valid.')
  const nodes =
    subject === 'project'
      ? projectNodes(parsed.data as ProjectViewFilter)
      : subject === 'initiative'
        ? initiativeNodes(parsed.data as InitiativeViewFilter)
        : planNodes(parsed.data as SavedPlanViewFilter)
  return nodes.length > 0 ? { logic: 'and', conditions: nodes } : undefined
}

/** The field a Team scope narrows by, where the list has one. */
const TEAM_FIELD: Partial<Record<ConvertedSubject, string>> = {
  issue: 'team',
  project: 'team',
  initiative: 'leadTeam',
}

/** A Team scope becomes a condition; an Initiative scope has no field. */
function withScope(
  subject: ConvertedSubject,
  view: SavedViewSource,
  filter: ViewGroup | undefined
): ViewGroup | undefined {
  if (view.scopeType === 'tenant' || view.scopeType === 'project') return filter
  const field = view.scopeType === 'team' ? TEAM_FIELD[subject] : undefined
  if (!field || !view.scopeId)
    return stop(`Its ${view.scopeType} scope has no matching view field.`)
  const scope: ViewCondition = {
    field,
    operator: 'has-any',
    value: [view.scopeId],
  }
  if (!filter) return { logic: 'and', conditions: [scope] }
  return filter.logic === 'and'
    ? { logic: 'and', conditions: [scope, ...filter.conditions] }
    : { logic: 'and', conditions: [scope, filter] }
}

const SORT_BY_ORDER: Record<string, { field: string; descending: boolean }> = {
  updated: { field: 'updatedAt', descending: true },
  created: { field: 'createdAt', descending: true },
  completed: { field: 'completedAt', descending: true },
  priority: { field: 'priority', descending: false },
  manual: { field: 'position', descending: false },
}

/** The stored display keys a list view can still hold. */
function displayOf(
  subject: ConvertedSubject,
  stored: unknown
): Omit<ViewDefinition, 'filter'> {
  const display = (stored ?? {}) as {
    layout?: string
    groupBy?: string
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
    properties?: string[]
  }
  const resource = RESOURCE_VIEWS[RESOURCE_BY_SUBJECT[subject]]
  if (!resource) return {}
  const order = display.orderBy ? SORT_BY_ORDER[display.orderBy] : undefined
  const sortField =
    order?.field ??
    (resource.sortable?.includes(display.orderBy ?? '')
      ? display.orderBy
      : undefined)
  const chosen = display.properties?.filter((id) =>
    resource.columns.some((column) => column.id === id)
  )
  // The older lists always showed what cannot be hidden, without storing it.
  const columns = chosen?.length
    ? [
        ...resource.columns.flatMap((column) =>
          column.hideable === false ? [column.id] : []
        ),
        ...chosen.filter((id) => resource.columnsById[id]?.hideable !== false),
      ]
    : undefined
  const layout = resource.layouts.find((item) => item === display.layout)
  const groupBy =
    display.groupBy === 'none'
      ? null
      : display.groupBy && resource.fieldsById[display.groupBy]?.groupable
        ? display.groupBy
        : undefined
  const shown = {
    ...(layout ? { layout } : {}),
    ...(groupBy !== undefined ? { groupBy } : {}),
  }
  return {
    ...(sortField
      ? {
          sort: [
            {
              field: sortField,
              direction:
                display.orderDirection ?? (order?.descending ? 'desc' : 'asc'),
            },
          ],
        }
      : {}),
    ...(columns ? { columns } : {}),
    ...(Object.keys(shown).length > 0 ? { display: shown } : {}),
  }
}

/** One stored view as a list view, or the reason it cannot become one. */
export function convertSavedView(
  view: SavedViewSource
): { data: ConvertedView; reason: null } | { data: null; reason: string } {
  try {
    const subject =
      CONVERTED_SUBJECT_TYPES.find((type) => type === view.subjectType) ??
      stop(`${view.subjectType} views stay where they are.`)
    const name = view.name.trim()
    if (!name || name.length > 120) stop('Its name is empty or too long.')
    const filter = withScope(subject, view, filterOf(subject, view.filters))
    const definition: ViewDefinition = {
      ...(filter ? { filter } : {}),
      ...displayOf(subject, view.display),
    }
    const resource = RESOURCE_VIEWS[RESOURCE_BY_SUBJECT[subject]]
    if (resource) {
      const checked = validateDefinition(resource, definition)
      if (!checked.valid)
        stop(checked.errors[0]?.message ?? 'The result is not a valid view.')
    }
    return {
      data: {
        id: view.id,
        tenantId: view.tenantId,
        resourceKey: RESOURCE_BY_SUBJECT[subject],
        projectId: view.scopeType === 'project' ? view.scopeId : null,
        ownerUserId: view.ownerUserId,
        name,
        description: (view.description ?? '').slice(0, 280),
        definition,
        visibility: view.visibility === 'shared' ? 'organization' : 'private',
        createdAt: view.createdAt,
        updatedAt: view.updatedAt,
      },
      reason: null,
    }
  } catch (error) {
    if (!(error instanceof Unconvertible)) throw error
    return { data: null, reason: error.message }
  }
}

/** The older preference key of each list, first one winning its default. */
export const PREFERENCE_KEY_MOVES: Readonly<Record<string, readonly string[]>> =
  {
    'projects.issues': ['issues.status', 'project-issues.status'],
    'projects.projects': ['projects.status'],
    'projects.goals': ['goals.status'],
    'projects.initiatives': ['initiatives.status'],
    'projects.cycles': ['cycles.status'],
    'projects.teams': ['teams.status'],
    'projects.plans': ['plans.status'],
  }

const renameRef = (ref: string) =>
  ref === 'system:workspace' ? 'system:all' : ref

/**
 * A person's view preferences with each list's choices copied to its new key.
 * Old keys stay, and a new key already there is left alone. Null means there is
 * nothing to add.
 */
export function movePreferenceKeys(stored: unknown) {
  const parsed = viewPreferenceMapSchema.safeParse(stored)
  if (!parsed.success) return null
  const map = parsed.data
  const next = { ...map }
  let changed = false

  for (const [target, sources] of Object.entries(PREFERENCE_KEY_MOVES)) {
    if (map[target]) continue
    // Variants of a key belong to it too: `issues.status.project`, and
    // `plans.prj_1.status`, which each Project had of its own.
    const keys = Object.keys(map).filter((key) =>
      sources.some(
        (source) =>
          key === source ||
          key.startsWith(`${source}.`) ||
          (source === 'plans.status' && /^plans\..+\.status$/.test(key))
      )
    )
    if (keys.length === 0) continue
    keys.sort(
      (a, b) =>
        Number(!sources.includes(a)) - Number(!sources.includes(b)) ||
        sources.indexOf(a) - sources.indexOf(b)
    )
    const found = keys.map((key) => map[key]!)
    const union = (refs: string[]) => [...new Set(refs.map(renameRef))]
    const pinned = union(found.flatMap((item) => item.pinnedViewRefs ?? []))
    const defaultRef = found.find((item) => item.defaultViewRef)
    next[target] = {
      defaultViewRef: defaultRef ? renameRef(defaultRef.defaultViewRef!) : null,
      favoriteViewRefs: union(
        found.flatMap((item) => item.favoriteViewRefs)
      ).slice(0, 100),
      ...(pinned.length ? { pinnedViewRefs: pinned.slice(0, 10) } : {}),
    }
    changed = true
  }
  return changed ? next : null
}
