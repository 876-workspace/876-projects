import { z } from 'zod'

import { statisticScopeSchema } from '../metrics/definition.js'
import { relativePeriodKeySchema } from '../metrics/periods.js'

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const reportValueTypeSchema = z.enum([
  'string',
  'number',
  'money',
  'date',
  'enum',
  'id',
  'boolean',
  'percent',
])

export const filterOperatorSchema = z.enum([
  'eq',
  'neq',
  'in',
  'nin',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'between',
])

export const reportColumnSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().min(1),
  type: reportValueTypeSchema,
  align: z.enum(['left', 'center', 'right']),
  defaultVisible: z.boolean(),
  sortable: z.boolean(),
  groupable: z.boolean(),
  /** Summed when rows are grouped, and totalled in the result. */
  aggregate: z.literal('sum').optional(),
  /** This column names the value of another column and travels with its grouping. */
  labelOf: kebabKeySchema.optional(),
})

export const reportFilterSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().min(1),
  type: reportValueTypeSchema,
  operators: z.array(filterOperatorSchema).min(1),
  options: z
    .array(z.strictObject({ label: z.string().min(1), value: z.string() }))
    .optional(),
})

export const reportSortSchema = z.strictObject({
  field: kebabKeySchema,
  direction: z.enum(['asc', 'desc']),
})

export const reportCapabilitiesSchema = z.strictObject({
  export: z.boolean(),
  chart: z.boolean(),
  save: z.boolean(),
})

export const reportDefinitionSchema = z.strictObject({
  key: kebabKeySchema,
  name: z.string().min(1),
  description: z.string().min(1),
  category: kebabKeySchema,
  scopes: z.array(statisticScopeSchema).min(1),
  /** What one row is. */
  grain: z.string().min(1),
  /** The date the period selects on; `null` when the report takes no period. */
  dateField: kebabKeySchema.nullable(),
  period: z.strictObject({
    /** `required` falls back to `default`; `optional` applies only when given. */
    mode: z.enum(['required', 'optional', 'none']),
    default: relativePeriodKeySchema.nullable(),
  }),
  /** Which records are included, in words. */
  lifecycle: z.string().min(1),
  columns: z.array(reportColumnSchema).min(1),
  filters: z.array(reportFilterSchema),
  defaultSort: z.array(reportSortSchema),
  groupings: z.array(kebabKeySchema).optional(),
  defaultGroup: z.array(kebabKeySchema).optional(),
  capabilities: reportCapabilitiesSchema,
  permission: z.string().min(1),
  requires: z.strictObject({ modules: z.array(z.string().min(1)) }),
  /** Metric keys whose totals this report reconciles with. */
  reconciles: z.array(kebabKeySchema),
})

export type ReportDefinition = z.infer<typeof reportDefinitionSchema>
export type ReportColumn = z.infer<typeof reportColumnSchema>
export type ReportFilter = z.infer<typeof reportFilterSchema>
export type ReportSort = z.infer<typeof reportSortSchema>
export type FilterOperator = z.infer<typeof filterOperatorSchema>

function assertUniqueKeys(keys: readonly string[], label: string): void {
  if (new Set(keys).size !== keys.length)
    throw new Error(`Report definition has duplicate ${label} keys.`)
}

export function defineReport<const T extends ReportDefinition>(input: T): T {
  const definition = reportDefinitionSchema.parse(input) as T
  const name = `Report "${definition.key}"`
  if (new Set(definition.scopes).size !== definition.scopes.length)
    throw new Error(`${name} declares a scope twice.`)

  assertUniqueKeys(
    definition.columns.map((column) => column.key),
    'column'
  )
  assertUniqueKeys(
    definition.filters.map((filter) => filter.key),
    'filter'
  )
  const columns = new Map(
    definition.columns.map((column) => [column.key, column])
  )

  if (definition.period.mode === 'none') {
    if (definition.dateField !== null || definition.period.default !== null)
      throw new Error(`${name} takes no period and so no date field.`)
  } else {
    if (definition.dateField === null)
      throw new Error(`${name} takes a period and needs a dateField.`)
    if (
      definition.period.mode === 'required' &&
      definition.period.default === null
    )
      throw new Error(`${name} requires a period and needs a default.`)
  }

  for (const sort of definition.defaultSort) {
    const column = columns.get(sort.field)
    if (!column)
      throw new Error(`Default sort field "${sort.field}" is not a column.`)
    if (!column.sortable)
      throw new Error(`Default sort field "${sort.field}" is not sortable.`)
  }
  for (const column of definition.columns)
    if (column.labelOf && !columns.has(column.labelOf))
      throw new Error(`Column "${column.key}" labels an unknown column.`)
  for (const grouping of definition.groupings ?? []) {
    const column = columns.get(grouping)
    if (!column)
      throw new Error(`Grouping field "${grouping}" is not a column.`)
    if (!column.groupable)
      throw new Error(`Grouping field "${grouping}" is not groupable.`)
  }
  for (const key of definition.defaultGroup ?? [])
    if (!definition.groupings?.includes(key))
      throw new Error(`Default group "${key}" is not a grouping.`)

  return definition
}
