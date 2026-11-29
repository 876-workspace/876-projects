import { z } from 'zod'

import { relativePeriodKeySchema } from './periods.js'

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
})

export const reportFilterSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().min(1),
  type: reportValueTypeSchema,
  operators: z.array(filterOperatorSchema).min(1),
  options: z
    .array(
      z.strictObject({
        label: z.string().min(1),
        value: z.union([z.string(), z.number(), z.boolean()]),
      })
    )
    .optional(),
})

export const reportSortSchema = z.strictObject({
  field: kebabKeySchema,
  direction: z.enum(['asc', 'desc']),
})

export const reportCapabilitiesSchema = z.strictObject({
  pin: z.boolean(),
  customize: z.boolean(),
  save: z.boolean(),
  export: z.boolean(),
  print: z.boolean(),
  compare: z.boolean(),
  group: z.boolean(),
  chart: z.boolean(),
})

export const reportDefinitionSchema = z.strictObject({
  key: kebabKeySchema,
  version: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string().min(1),
  category: kebabKeySchema,
  keywords: z.array(z.string().min(1)),
  grain: z.string().min(1),
  period: z.strictObject({
    kind: z.enum(['range', 'as-of']),
    dateField: z.string().min(1),
    default: relativePeriodKeySchema,
  }),
  currencyMode: z.enum(['grouped', 'base', 'transaction', 'single']),
  columns: z.array(reportColumnSchema).min(1),
  filters: z.array(reportFilterSchema),
  defaultSort: z.array(reportSortSchema),
  groupings: z.array(kebabKeySchema).optional(),
  capabilities: reportCapabilitiesSchema,
  drilldowns: z.array(kebabKeySchema).optional(),
  requires: z
    .strictObject({ modules: z.array(kebabKeySchema).optional() })
    .optional(),
  inclusion: z.string().min(1),
  help: z.string().min(1).optional(),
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
  const columns = new Map(
    definition.columns.map((column) => [column.key, column])
  )
  const filters = new Set(definition.filters.map((filter) => filter.key))

  assertUniqueKeys(
    definition.columns.map((column) => column.key),
    'column'
  )
  assertUniqueKeys(
    definition.filters.map((filter) => filter.key),
    'filter'
  )

  for (const sort of definition.defaultSort) {
    const column = columns.get(sort.field)
    if (!column)
      throw new Error(`Default sort field "${sort.field}" is not a column.`)
    if (!column.sortable)
      throw new Error(`Default sort field "${sort.field}" is not sortable.`)
  }
  for (const filter of definition.filters) {
    if (!columns.has(filter.key))
      throw new Error(`Filter field "${filter.key}" is not a column.`)
  }
  for (const grouping of definition.groupings ?? []) {
    const column = columns.get(grouping)
    if (!column)
      throw new Error(`Grouping field "${grouping}" is not a column.`)
    if (!column.groupable)
      throw new Error(`Grouping field "${grouping}" is not groupable.`)
  }
  for (const drilldown of definition.drilldowns ?? []) {
    if (!columns.has(drilldown) && !filters.has(drilldown))
      throw new Error(`Drilldown field "${drilldown}" is not declared.`)
  }

  return definition
}
