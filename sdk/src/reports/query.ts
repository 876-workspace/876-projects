import { z } from 'zod'

import { relativePeriodKeySchema } from '../metrics/periods.js'
import { metricScopeSchema } from '../metrics/query.js'
import {
  filterOperatorSchema,
  reportSortSchema,
  type ReportDefinition,
} from './definition.js'

const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])
const filterValueSchema = z.union([scalarSchema, z.array(scalarSchema)])

export type FilterScalar = z.infer<typeof scalarSchema>
export type FilterNode =
  | { and: FilterNode[] }
  | { or: FilterNode[] }
  | {
      field: string
      op: z.infer<typeof filterOperatorSchema>
      value: z.infer<typeof filterValueSchema>
    }

export const filterNodeSchema: z.ZodType<FilterNode> = z.lazy(() =>
  z.union([
    z.strictObject({ and: z.array(filterNodeSchema).min(1) }),
    z.strictObject({ or: z.array(filterNodeSchema).min(1) }),
    z.strictObject({
      field: z.string().min(1),
      op: filterOperatorSchema,
      value: filterValueSchema,
    }),
  ])
)

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export const REPORT_MAX_LIMIT = 500

export const reportRunQuerySchema = z.strictObject({
  key: z.string().min(1),
  scope: metricScopeSchema,
  /** An IANA timezone for relative periods; defaults to UTC. */
  timezone: z
    .string()
    .min(1)
    .refine(isTimezone, 'The timezone is not a valid IANA timezone.')
    .optional(),
  period: z
    .strictObject({
      key: relativePeriodKeySchema,
      from: z.number().int().nonnegative().optional(),
      to: z.number().int().positive().optional(),
    })
    .optional(),
  columns: z.array(z.string().min(1)).min(1).optional(),
  filters: filterNodeSchema.optional(),
  group: z.array(z.string().min(1)).min(1).optional(),
  sort: z.array(reportSortSchema).optional(),
  limit: z.number().int().min(1).max(REPORT_MAX_LIMIT).optional(),
  cursor: z.string().min(1).optional(),
})

export type ReportRunQuery = z.infer<typeof reportRunQuerySchema>
export type ReportQueryError = {
  code: 'reports/invalid-query'
  message: string
  param?: string
}
/** A validated query with the definition's default sort and grouping applied. */
export type NormalizedReportQuery = Omit<ReportRunQuery, 'sort' | 'group'> & {
  sort: z.infer<typeof reportSortSchema>[]
  group: string[]
}
export type ReportQueryResult =
  | { data: NormalizedReportQuery; error: null }
  | { data: null; error: ReportQueryError }

function invalid(message: string, param?: string): ReportQueryResult {
  return {
    data: null,
    error: {
      code: 'reports/invalid-query',
      message,
      ...(param ? { param } : {}),
    },
  }
}

function filterError(
  node: FilterNode,
  allowed: Map<string, ReadonlySet<string>>,
  depth: number,
  count: { value: number }
): string | null {
  count.value += 1
  if (count.value > 50) return 'Report filters may contain at most 50 nodes.'
  if (depth > 3) return 'Report filters may be at most three levels deep.'
  if ('and' in node || 'or' in node) {
    for (const child of 'and' in node ? node.and : node.or) {
      const error = filterError(child, allowed, depth + 1, count)
      if (error) return error
    }
    return null
  }
  const operators = allowed.get(node.field)
  if (!operators) return `Unknown report filter "${node.field}".`
  if (!operators.has(node.op))
    return `Operator "${node.op}" is not allowed for "${node.field}".`
  return null
}

/** The columns a grouped result can carry: the group keys, their labels and the sums. */
export function availableColumns(
  definition: ReportDefinition,
  group: readonly string[]
) {
  if (!definition.groupings) return definition.columns
  return definition.columns.filter(
    (column) =>
      group.includes(column.key) ||
      (column.labelOf !== undefined && group.includes(column.labelOf)) ||
      column.aggregate === 'sum'
  )
}

/** Validates a query against its definition; returns a typed error instead of throwing. */
export function parseReportQuery(
  definition: ReportDefinition,
  input: unknown
): ReportQueryResult {
  const parsed = reportRunQuerySchema.safeParse(input)
  if (!parsed.success)
    return invalid(
      parsed.error.issues[0]?.message ?? 'The report query is invalid.',
      parsed.error.issues[0]?.path.join('.') || undefined
    )
  const query = parsed.data
  const name = `Report "${definition.key}"`

  if (query.key !== definition.key)
    return invalid(`Query key "${query.key}" does not match ${name}.`, 'key')
  if (!definition.scopes.includes(query.scope.type))
    return invalid(
      `${name} cannot run for a ${query.scope.type} scope.`,
      'scope'
    )
  if (query.period) {
    if (definition.period.mode === 'none')
      return invalid(`${name} takes no period.`, 'period')
    const { key, from, to } = query.period
    if (key === 'custom') {
      if (from === undefined || to === undefined || from >= to)
        return invalid(
          'Custom periods require a valid from and to range.',
          'period'
        )
    } else if (from !== undefined || to !== undefined)
      return invalid('The from and to values need the custom period.', 'period')
  }

  const groupings = new Set(definition.groupings ?? [])
  for (const key of query.group ?? [])
    if (!groupings.has(key))
      return invalid(`Unknown report grouping "${key}".`, 'group')
  const group = query.group ?? definition.defaultGroup ?? []

  const known = new Map(
    availableColumns(definition, group).map((column) => [column.key, column])
  )
  for (const key of query.columns ?? [])
    if (!known.has(key))
      return invalid(`Unknown report column "${key}".`, 'columns')
  for (const sort of query.sort ?? [])
    if (!known.get(sort.field)?.sortable)
      return invalid(`Unknown report sort field "${sort.field}".`, 'sort')

  if (query.filters) {
    const allowed = new Map(
      definition.filters.map((filter) => [
        filter.key,
        new Set<string>(filter.operators),
      ])
    )
    const error = filterError(query.filters, allowed, 1, { value: 0 })
    if (error) return invalid(error, 'filters')
  }

  return {
    data: {
      ...query,
      group,
      sort:
        query.sort ??
        definition.defaultSort.filter((sort) => known.has(sort.field)),
    },
    error: null,
  }
}

/** The value a filter tree requires `field` to equal, when every matching row must have it. */
export function requiredEquality(
  node: FilterNode | undefined,
  field: string
): FilterScalar | undefined {
  if (!node) return undefined
  if ('and' in node) {
    for (const child of node.and) {
      const found = requiredEquality(child, field)
      if (found !== undefined) return found
    }
    return undefined
  }
  if ('or' in node) return undefined
  return node.field === field && node.op === 'eq' && !Array.isArray(node.value)
    ? node.value
    : undefined
}

function compare(a: FilterScalar, b: FilterScalar): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  // Money travels as integer text, so numeric text compares as a number.
  return String(a).localeCompare(String(b), 'en', { numeric: true })
}

/** Whether one row of values passes a filter tree. */
export function matchesFilter(
  node: FilterNode,
  row: Readonly<Record<string, FilterScalar | undefined>>
): boolean {
  if ('and' in node) return node.and.every((child) => matchesFilter(child, row))
  if ('or' in node) return node.or.some((child) => matchesFilter(child, row))

  const actual = row[node.field] ?? null
  const values = Array.isArray(node.value) ? node.value : [node.value]
  const first = values[0] ?? null
  const ordered = (test: (difference: number) => boolean) =>
    actual !== null && first !== null && test(compare(actual, first))

  switch (node.op) {
    case 'eq':
      return actual === first
    case 'neq':
      return actual !== first
    case 'in':
      return values.includes(actual)
    case 'nin':
      return !values.includes(actual)
    case 'gt':
      return ordered((difference) => difference > 0)
    case 'gte':
      return ordered((difference) => difference >= 0)
    case 'lt':
      return ordered((difference) => difference < 0)
    case 'lte':
      return ordered((difference) => difference <= 0)
    case 'contains':
      return String(actual ?? '')
        .toLowerCase()
        .includes(String(first ?? '').toLowerCase())
    case 'between': {
      const last = values[1] ?? null
      return (
        ordered((difference) => difference >= 0) &&
        last !== null &&
        compare(actual!, last) <= 0
      )
    }
  }
}
