import type {
  IssueFilter,
  IssueFilterCondition,
} from '@876/projects/contracts'

import { badInput, unsupported } from './linear-compat.errors.js'
import { priorityToName, prioritiesLte } from './linear-compat.mapping.js'

type Comparator<T> = {
  eq?: T | null
  neq?: T | null
  in?: T[] | null
  nin?: T[] | null
  lte?: number | null
  lt?: number | null
  gt?: number | null
  gte?: number | null
  null?: boolean | null
}

export type LinearIssueFilter = {
  id?: Comparator<string> | null
  team?: { id?: Comparator<string> | null } | null
  state?: { id?: Comparator<string> | null } | null
  assignee?: { id?: Comparator<string> | null; null?: boolean | null } | null
  project?: { id?: Comparator<string> | null; null?: boolean | null } | null
  cycle?: { id?: Comparator<string> | null; null?: boolean | null } | null
  priority?: Comparator<number> | null
  labels?: {
    id?: Comparator<string> | null
    some?: { id?: Comparator<string> | null } | null
    every?: unknown
    null?: boolean | null
  } | null
  and?: unknown
  or?: unknown
}

export type TranslatedFilter = {
  /** Native IssueFilter JSON, or undefined when no native condition applies. */
  filterJson: string | undefined
  /** Positive id constraint (eq / in); empty array means nothing can match. */
  includeIds: string[] | undefined
  excludeIds: string[]
  matchesNothing: boolean
}

function present<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined
}

/** Converts a Linear comparator on ids/enums into native conditions. */
function comparatorConditions<T extends string | number>(
  field: IssueFilterCondition['field'],
  comparator: Comparator<T>,
  path: ReadonlyArray<string | number>,
  map: (value: T) => string,
  state: { nothing: boolean },
  allowNull: boolean
): IssueFilterCondition[] {
  const out: IssueFilterCondition[] = []
  for (const key of Object.keys(comparator) as Array<keyof Comparator<T>>) {
    const value = comparator[key]
    if (!present(value)) continue
    switch (key) {
      case 'eq':
        out.push({ kind: 'condition', field, operator: 'is', value: map(value as T) })
        break
      case 'neq':
        out.push({ kind: 'condition', field, operator: 'isNot', value: map(value as T) })
        break
      case 'in': {
        const list = (value as T[]).map(map)
        if (list.length === 0) state.nothing = true
        else out.push({ kind: 'condition', field, operator: 'isAnyOf', value: list })
        break
      }
      case 'nin': {
        const list = (value as T[]).map(map)
        if (list.length > 0)
          out.push({ kind: 'condition', field, operator: 'isNoneOf', value: list })
        break
      }
      case 'null':
        if (!allowNull)
          throw unsupported(`null filter on ${String(field)}.`, [...path, key])
        out.push({
          kind: 'condition',
          field,
          operator: value === true ? 'isEmpty' : 'isNotEmpty',
        })
        break
      case 'lte':
        if (field !== 'priority')
          throw unsupported(`lte filter on ${String(field)}.`, [...path, key])
        {
          const names = prioritiesLte(value as number)
          out.push({ kind: 'condition', field, operator: 'isAnyOf', value: names })
        }
        break
      default:
        throw unsupported(`${key} filter on ${String(field)}.`, [...path, key])
    }
  }
  return out
}

function idList(
  comparator: Comparator<string>,
  key: 'eq' | 'in' | 'neq' | 'nin'
): string[] | undefined {
  const value = comparator[key]
  if (!present(value)) return undefined
  return Array.isArray(value) ? value : [value]
}

/**
 * Translates a Linear IssueFilter into the native filter. `ids` are resolved
 * by the caller (identifiers and import aliases to native ids).
 */
export function translateIssueFilter(
  filter: LinearIssueFilter | null | undefined,
  path: ReadonlyArray<string | number>,
  resolveIds: (values: string[]) => string[]
): TranslatedFilter {
  const result: TranslatedFilter = {
    filterJson: undefined,
    includeIds: undefined,
    excludeIds: [],
    matchesNothing: false,
  }
  if (!filter) return result
  const base = [...path, 'filter']
  if (present(filter.and) || present(filter.or))
    throw unsupported('and/or in IssueFilter.', [
      ...base,
      present(filter.and) ? 'and' : 'or',
    ])
  const state = { nothing: false }
  const conditions: IssueFilterCondition[] = []
  const ident = (value: string) => value

  if (filter.id) {
    const eq = idList(filter.id, 'eq')
    const inn = idList(filter.id, 'in')
    for (const key of Object.keys(filter.id))
      if (!['eq', 'neq', 'in', 'nin'].includes(key))
        throw unsupported(`${key} filter on id.`, [...base, 'id', key])
    for (const list of [eq, inn]) {
      if (!list) continue
      const ids = resolveIds(list)
      result.includeIds = result.includeIds
        ? result.includeIds.filter((id) => ids.includes(id))
        : ids
    }
    for (const key of ['neq', 'nin'] as const) {
      const list = idList(filter.id, key)
      if (list) result.excludeIds.push(...resolveIds(list))
    }
    if (result.includeIds && result.includeIds.length === 0)
      state.nothing = true
  }
  const relation = (
    name: 'team' | 'state' | 'assignee' | 'project' | 'cycle',
    field: IssueFilterCondition['field'],
    allowNull: boolean
  ) => {
    const value = filter[name] as
      | { id?: Comparator<string> | null; null?: boolean | null }
      | null
      | undefined
    if (!value) return
    if (present(value.id))
      conditions.push(
        ...comparatorConditions(field, value.id, [...base, name, 'id'], ident, state, false)
      )
    if (present(value.null)) {
      if (!allowNull) throw unsupported(`null filter on ${name}.`, [...base, name, 'null'])
      conditions.push({
        kind: 'condition',
        field,
        operator: value.null === true ? 'isEmpty' : 'isNotEmpty',
      })
    }
  }
  relation('team', 'team', false)
  relation('state', 'status', false)
  relation('assignee', 'assignee', true)
  relation('project', 'project', true)
  relation('cycle', 'cycle', true)

  if (filter.priority)
    conditions.push(
      ...comparatorConditions(
        'priority',
        filter.priority,
        [...base, 'priority'],
        (value) => priorityToName(value as number),
        state,
        false
      )
    )
  if (filter.labels) {
    if (present(filter.labels.every))
      throw unsupported('every in labels filter.', [...base, 'labels', 'every'])
    const comparator = filter.labels.id ?? filter.labels.some?.id
    if (present(comparator))
      conditions.push(
        ...comparatorConditions('label', comparator, [...base, 'labels', 'id'], ident, state, false)
      )
    if (present(filter.labels.null))
      conditions.push({
        kind: 'condition',
        field: 'label',
        operator: filter.labels.null === true ? 'isEmpty' : 'isNotEmpty',
      })
  }
  if (conditions.length > 20) throw badInput('Too many filter conditions (max 20).')
  result.matchesNothing = state.nothing
  if (conditions.length > 0) {
    const native: IssueFilter = {
      v: 1,
      root: { kind: 'group', op: 'and', children: conditions },
    }
    result.filterJson = JSON.stringify(native)
  }
  return result
}
