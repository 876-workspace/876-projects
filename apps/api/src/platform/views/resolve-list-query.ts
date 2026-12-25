import {
  combineViewFilters,
  decodeViewState,
  resolveViewSort,
  validateDefinition,
  type ResourceViewsDefinition,
  type ViewDefinition,
  type ViewFilterNode,
  type ViewGroup,
  type ViewSort,
} from '@876/projects/views'

import {
  getError,
  type ProjectsError,
  type ProjectsErrorCode,
} from '../../http/errors.js'
import {
  compileToPrismaOrderBy,
  compileToPrismaWhere,
  ViewError,
  type PrismaOrderBy,
  type PrismaWhere,
  type ViewFieldMap,
  type ViewSortMap,
} from './compile.js'

/** The list parameters that select a view (D08). */
export type ListViewParams = {
  view?: string
  filter?: string
  sort?: string
}

export type ListViewViewer = { userId: string | null }

/** Reads a saved view under the caller's own identity; null when hidden. */
export type SavedViewReader = (
  viewId: string
) => Promise<{ resourceKey: string; definition: ViewDefinition } | null>

export type ResolvedListQuery = {
  /** The view and the extra conditions. Scope is added by the caller. */
  where: PrismaWhere
  orderBy: PrismaOrderBy[]
  sort: ViewSort
  /** The conditions that run, for callers whose behaviour depends on them. */
  filter: ViewGroup | undefined
}

type Failure = { data: null; error: ProjectsError }

const fail = (
  code: ProjectsErrorCode,
  param: string,
  description?: string
): Failure => ({
  data: null,
  error: getError(code, { param, ...(description ? { description } : {}) }),
})

/** Every field a filter tree mentions, with the values it asks for. */
export function filterConditions(
  filter: ViewGroup | undefined
): Array<{ field: string; value: unknown }> {
  const found: Array<{ field: string; value: unknown }> = []
  const visit = (node: ViewFilterNode) => {
    if ('logic' in node) node.conditions.forEach(visit)
    else found.push({ field: node.field, value: node.value })
  }
  if (filter) visit(filter)
  return found
}

/**
 * Turns `view`, `filter` and `sort` into a database query. Any part that does
 * not decode or names something unknown is an error: a list is never returned
 * unfiltered instead.
 */
export async function resolveListQuery(input: {
  resource: ResourceViewsDefinition
  /** Built after the filter is known, so costly lookups run only when asked. */
  fieldMap: (
    filter: ViewGroup | undefined
  ) => ViewFieldMap | Promise<ViewFieldMap>
  sortMap: ViewSortMap
  query: ListViewParams
  viewer: ListViewViewer
  readSavedView: SavedViewReader
  now?: Date
  timeZone?: string
}): Promise<{ data: ResolvedListQuery; error: null } | Failure> {
  const { resource, query, viewer } = input
  const decoded = decodeViewState(query, resource)
  if (!decoded.state) {
    const [first] = decoded.errors
    return fail(
      first?.param === 'sort' ? 'views/invalid-sort' : 'views/invalid-filter',
      first?.param ?? 'view',
      first?.message
    )
  }
  const state = decoded.state
  const ref = state.view ?? `system:${resource.defaultView}`
  const id = ref.slice(ref.indexOf(':') + 1)

  let base: ViewDefinition
  let filter: ViewGroup | undefined
  if (ref.startsWith('system:')) {
    base = resource.systemViewsById[id]!.definition
    filter = combineViewFilters(base.filter, state.filter)
  } else {
    const saved = await input.readSavedView(id)
    if (!saved || saved.resourceKey !== resource.resource)
      return fail('projects/list-view-not-found', 'view')
    const checked = validateDefinition(resource, saved.definition)
    if (!checked.valid)
      return fail(
        'views/invalid-filter',
        'view',
        checked.errors[0]?.message ?? 'This saved view needs repair.'
      )
    base = checked.definition
    // Unsaved conditions replace a saved view's own (D08).
    filter = state.filter ?? base.filter
  }
  const sort = resolveViewSort(resource, state.sort, base.sort) ?? []

  try {
    const fieldMap = await input.fieldMap(filter)
    const where = compileToPrismaWhere(filter, fieldMap, {
      now: input.now ?? new Date(),
      ...(input.timeZone ? { timeZone: input.timeZone } : {}),
      ...(viewer.userId ? { userId: viewer.userId } : {}),
      resource,
    })
    return {
      data: {
        where,
        orderBy: compileToPrismaOrderBy(sort, input.sortMap),
        sort,
        filter,
      },
      error: null,
    }
  } catch (error) {
    if (!(error instanceof ViewError)) throw error
    return fail(error.code as ProjectsErrorCode, 'filter', error.message)
  }
}

/** True when a request selects a view, as opposed to the older query fields. */
export function selectsView(query: ListViewParams) {
  return (
    query.view !== undefined ||
    query.sort !== undefined ||
    query.filter !== undefined
  )
}

/** The older fields a request also carries, which may not join a view. */
export function mixedParams(
  query: Record<string, unknown>,
  legacy: readonly string[]
) {
  return legacy.filter((key) => query[key] !== undefined)
}

export function mixedParamsError(keys: readonly string[]): ProjectsError {
  return getError('views/invalid-query', {
    param: keys[0]!,
    description: `${keys.join(', ')} cannot be combined with view, filter or sort.`,
  })
}
