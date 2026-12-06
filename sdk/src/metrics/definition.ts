import { z } from 'zod'

import { granularitySchema, relativePeriodKeySchema } from './periods.js'

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const metricUnitSchema = z.enum([
  'money',
  'count',
  'percent',
  'duration',
])
export const metricTemporalSchema = z.enum(['flow', 'snapshot', 'cohort'])
export const statisticScopeSchema = z.enum([
  'organization',
  'project',
  'goal',
  'team',
  'user',
  'platform',
])
export const metricDirectionSchema = z.enum([
  'up-is-good',
  'down-is-good',
  'neutral',
])

export type MetricUnit = z.infer<typeof metricUnitSchema>
export type StatisticScope = z.infer<typeof statisticScopeSchema>
export type MetricTemporal = z.infer<typeof metricTemporalSchema>
export type MetricDirection = z.infer<typeof metricDirectionSchema>

export const metricDefinitionSchema = z.strictObject({
  key: kebabKeySchema,
  name: z.string().min(1),
  description: z.string().min(1),
  owner: kebabKeySchema,
  category: kebabKeySchema,
  scopes: z.array(statisticScopeSchema).min(1),
  unit: metricUnitSchema,
  temporal: metricTemporalSchema,
  dateField: kebabKeySchema.nullable(),
  currencyMode: z.enum(['grouped', 'none']),
  dimensions: z.array(
    z.strictObject({ key: kebabKeySchema, label: z.string().min(1) })
  ),
  granularities: z.array(granularitySchema),
  defaultPeriod: relativePeriodKeySchema.nullable(),
  comparison: z.boolean(),
  direction: metricDirectionSchema,
  permission: z.string().min(1),
  requires: z.strictObject({ modules: z.array(z.string().min(1)) }).optional(),
  drilldown: z.strictObject({ report: kebabKeySchema }).optional(),
  inclusion: z.string().min(1),
})

export type MetricDefinition = z.infer<typeof metricDefinitionSchema>

export function defineMetric<const T extends MetricDefinition>(
  definition: T
): T {
  if (
    Array.isArray(definition.scopes) &&
    (definition.scopes.length === 0 ||
      new Set(definition.scopes).size !== definition.scopes.length)
  )
    throw new Error(
      `Metric "${definition.key}" must declare at least one scope, without duplicates.`
    )
  const parsed = metricDefinitionSchema.parse(definition) as T
  const label = `Metric "${parsed.key}"`

  const keys = parsed.dimensions.map((dimension) => dimension.key)
  if (new Set(keys).size !== keys.length)
    throw new Error(`${label} has duplicate dimension keys.`)

  if (parsed.temporal === 'snapshot') {
    if (parsed.dateField !== null)
      throw new Error(`${label} is a snapshot and must not have a dateField.`)
    if (parsed.defaultPeriod !== null)
      throw new Error(
        `${label} is a snapshot and must not have a defaultPeriod.`
      )
    if (parsed.granularities.length > 0)
      throw new Error(`${label} is a snapshot and must not have granularities.`)
  } else {
    if (parsed.dateField === null)
      throw new Error(`${label} is a ${parsed.temporal} and needs a dateField.`)
    if (parsed.defaultPeriod === null)
      throw new Error(
        `${label} is a ${parsed.temporal} and needs a defaultPeriod.`
      )
  }

  if (parsed.scopes.includes('platform')) {
    // Platform scope spans every organization: aggregate counts or grouped
    // currency totals only, never a split by organization (D14).
    if (parsed.unit !== 'count' && parsed.unit !== 'money')
      throw new Error(
        `${label} has a platform scope and must be a count or money aggregate.`
      )
    if (
      parsed.dimensions.some((dimension) =>
        /organi[sz]ation/.test(dimension.key)
      )
    )
      throw new Error(
        `${label} has a platform scope and must not break down by organization.`
      )
  }

  if (parsed.unit === 'money' && parsed.currencyMode !== 'grouped')
    throw new Error(`${label} is money and must use grouped currency mode.`)
  if (parsed.unit !== 'money' && parsed.currencyMode === 'grouped')
    throw new Error(`${label} is not money and must use currency mode none.`)

  return parsed
}
