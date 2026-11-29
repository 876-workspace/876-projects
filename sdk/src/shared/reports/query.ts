import { z } from 'zod'

import type { ReportDefinition } from './definition.js'
import { filterOperatorSchema, reportSortSchema } from './definition.js'
import { relativePeriodKeySchema } from './periods.js'

const filterValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])),
])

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

export const reportQuerySchema = z.strictObject({
  period: z.strictObject({
    key: relativePeriodKeySchema,
    from: z.number().int().nonnegative().optional(),
    to: z.number().int().positive().optional(),
  }),
  asOf: z.number().int().positive().optional(),
  columns: z.array(z.string().min(1)).optional(),
  filters: filterNodeSchema.optional(),
  groupBy: z.array(z.string().min(1)).optional(),
  sort: z.array(reportSortSchema).optional(),
  limit: z.number().int().min(1).max(500).optional(),
  startingAfter: z.string().min(1).optional(),
})

export type ReportQuery = z.infer<typeof reportQuerySchema>
export type ReportQueryError = {
  code: 'reports/invalid-query'
  message: string
  param?: string
}
export type ReportQueryResult =
  { data: ReportQuery; error: null } | { data: null; error: ReportQueryError }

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

function validateFilterTree(
  node: FilterNode,
  allowed: Map<string, ReadonlySet<string>>,
  depth: number,
  count: { value: number }
): ReportQueryResult | null {
  count.value += 1
  if (count.value > 50)
    return invalid('Report filters may contain at most 50 nodes.', 'filters')
  if (depth > 3)
    return invalid(
      'Report filters may be at most three levels deep.',
      'filters'
    )

  if ('and' in node || 'or' in node) {
    const children = 'and' in node ? node.and : node.or
    for (const child of children) {
      const error = validateFilterTree(child, allowed, depth + 1, count)
      if (error) return error
    }
    return null
  }

  const operators = allowed.get(node.field)
  if (!operators)
    return invalid(`Unknown report filter field "${node.field}".`, 'filters')
  if (!operators.has(node.op))
    return invalid(
      `Operator "${node.op}" is not allowed for "${node.field}".`,
      'filters'
    )
  return null
}

export function parseReportQuery(
  definition: ReportDefinition,
  input: unknown
): ReportQueryResult {
  const parsed = reportQuerySchema.safeParse(input)
  if (!parsed.success)
    return invalid(
      parsed.error.issues[0]?.message ?? 'The report query is invalid.'
    )

  const query = parsed.data
  if (
    query.period.key === 'custom' &&
    (query.period.from === undefined ||
      query.period.to === undefined ||
      query.period.from >= query.period.to)
  )
    return invalid(
      'Custom periods require a valid from and to range.',
      'period'
    )
  const columns = new Map(
    definition.columns.map((column) => [column.key, column])
  )
  for (const key of query.columns ?? []) {
    if (!columns.has(key))
      return invalid(`Unknown report column "${key}".`, 'columns')
  }
  for (const sort of query.sort ?? definition.defaultSort) {
    const column = columns.get(sort.field)
    if (!column)
      return invalid(`Unknown report sort field "${sort.field}".`, 'sort')
    if (!column.sortable)
      return invalid(`Report column "${sort.field}" is not sortable.`, 'sort')
  }
  const groupingKeys = new Set(definition.groupings ?? [])
  for (const key of query.groupBy ?? []) {
    const column = columns.get(key)
    if (!column || !groupingKeys.has(key))
      return invalid(`Unknown report grouping field "${key}".`, 'groupBy')
    if (!column.groupable)
      return invalid(`Report column "${key}" is not groupable.`, 'groupBy')
  }
  if (query.filters) {
    const allowed = new Map(
      definition.filters.map((filter) => [
        filter.key,
        new Set(filter.operators),
      ])
    )
    const error = validateFilterTree(query.filters, allowed, 1, { value: 0 })
    if (error) return error
  }

  return {
    data: { ...query, sort: query.sort ?? definition.defaultSort },
    error: null,
  }
}
