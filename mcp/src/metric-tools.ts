import type { McpServer } from '@modelcontextprotocol/server'
import {
  metricChangeBasisPoints,
  metricDefinitionSchema,
  metricResultSchema,
  type Granularity,
  type MetricDefinition,
  type MetricGroup,
  type MetricResult,
  type MetricUnit,
} from '@876/projects/metrics'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { z } from 'zod'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { metricGetSchema, metricListSchema } from './schemas.js'

const ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** Basis points as a percentage, without trailing zeros. */
const percent = (basisPoints: number) => `${basisPoints / 100}%`

function duration(totalSeconds: number): string {
  const parts = [
    [Math.floor(totalSeconds / 86_400), 'd'],
    [Math.floor(totalSeconds / 3_600) % 24, 'h'],
    [Math.floor(totalSeconds / 60) % 60, 'm'],
    [totalSeconds % 60, 's'],
  ] as const
  const first = parts.findIndex(([amount]) => amount > 0)
  if (first < 0) return '0s'
  // The two largest units are as much precision as a reader needs.
  return parts
    .slice(first, first + 2)
    .filter(([amount]) => amount > 0)
    .map(([amount, suffix]) => `${amount}${suffix}`)
    .join(' ')
}

/** Minor units to a decimal amount; BigInt so large totals stay exact. */
function money(value: string, currency: string): string {
  const digits =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  const amount = BigInt(value)
  const text = String(amount < 0n ? -amount : amount).padStart(digits + 1, '0')
  const cut = text.length - digits
  const decimal = digits ? `${text.slice(0, cut)}.${text.slice(cut)}` : text
  return `${currency} ${amount < 0n ? '-' : ''}${decimal}`
}

function formatValue(
  value: string,
  unit: MetricUnit,
  currency: string | null
): string {
  if (unit === 'percent') return percent(Number(value))
  if (unit === 'duration') return duration(Number(value))
  if (unit === 'money' && currency) return money(value, currency)
  return value
}

function formatTotal(group: MetricGroup, unit: MetricUnit): string {
  const value = formatValue(group.value, unit, group.currency)
  if (group.previous === null) return value
  const previous = formatValue(group.previous, unit, group.currency)
  const change = metricChangeBasisPoints(group.value, group.previous)
  // There is no relative change from zero, so only the earlier value is shown.
  return change === null
    ? `${value} (was ${previous})`
    : `${value} (${change > 0 ? '+' : ''}${percent(change)} vs ${previous})`
}

const bucketStart = (start: number, granularity: Granularity | null) =>
  new Date(start * 1000)
    .toISOString()
    .slice(0, granularity === 'hour' ? 16 : 10)

function formatResult(result: MetricResult): string[] {
  if (result.status === 'unavailable')
    return [`${result.key}: unavailable: ${result.error.message}`]
  const { unit, granularity } = result
  const lines = [
    `${result.key}: ${result.groups.map((group) => formatTotal(group, unit)).join('; ')}`,
  ]
  for (const group of result.groups) {
    const prefix =
      result.groups.length > 1 && group.currency ? `${group.currency} ` : ''
    for (const row of group.breakdown ?? [])
      lines.push(
        `  ${prefix}${row.label}: ${formatValue(row.value, unit, group.currency)}`
      )
    for (const bucket of group.series ?? [])
      lines.push(
        `  ${prefix}${bucketStart(bucket.start, granularity)}: ${formatValue(bucket.value, unit, group.currency)}`
      )
  }
  return lines
}

export function formatMetricResults(results: readonly MetricResult[]): string {
  return results.flatMap(formatResult).join('\n')
}

export function formatMetricDefinitions(
  definitions: readonly MetricDefinition[]
): string {
  return definitions
    .map((definition) => {
      const breakdowns = definition.dimensions.map((d) => d.key).join(', ')
      return [
        `${definition.key} — ${definition.name} (${definition.unit}, ${definition.temporal})`,
        `scopes: ${definition.scopes.join(', ')}`,
        ...(breakdowns ? [`breakdowns: ${breakdowns}`] : []),
      ].join('; ')
    })
    .join('\n')
}

export function registerMetricTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'metric.list',
    {
      description:
        'List the registered metrics with their keys, names, units and the scopes and breakdowns each one supports. Read it before metric.get to pick valid keys.',
      inputSchema: metricListSchema,
      outputSchema: z.object({ metrics: z.array(metricDefinitionSchema) }),
      annotations: ANNOTATIONS,
    },
    withToolErrorBoundary(async () => {
      const result = await client.metrics.definitions(config.organizationId)
      if (result.error) return toolError(result.error)
      return toolSuccess(formatMetricDefinitions(result.data.data), {
        metrics: result.data.data,
      })
    })
  )

  server.registerTool(
    'metric.get',
    {
      description:
        'Calculate up to 12 metrics in one call for one scope and time window. Each result carries the value, an optional comparison with an earlier period, and an optional time series or breakdown.',
      inputSchema: metricGetSchema,
      outputSchema: z.object({ results: z.array(metricResultSchema) }),
      annotations: ANNOTATIONS,
    },
    withToolErrorBoundary(async (args) => {
      const { keys, scope, ...options } = metricGetSchema.parse(args)
      const result = await client.metrics.query(config.organizationId, {
        scope,
        metrics: keys.map((key) => ({ key, ...options })),
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(formatMetricResults(result.data.data), {
        results: result.data.data,
      })
    })
  )
}
