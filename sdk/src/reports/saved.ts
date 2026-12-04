import { z } from 'zod'

import type { ReportDefinition } from './definition.js'
import {
  filterNodeSchema,
  parseReportQuery,
  reportRunQuerySchema,
  type FilterNode,
} from './query.js'
import { projectsReportRegistry } from './registry/index.js'
import type { ReportExportQuery } from './url.js'

/**
 * A saved report is a saved view with `subjectType: 'report'`: its filters hold
 * the query to run again and its display holds how to show it. It never holds
 * results.
 */
export const savedReportSpecSchema = reportRunQuerySchema.omit({
  limit: true,
  cursor: true,
})
export type SavedReportSpec = ReportExportQuery

/** A pin of a built-in report or of another saved report names only the report. */
export const savedReportPinSpecSchema = z.strictObject({
  key: z.string().min(1),
})
export type SavedReportPinSpec = z.infer<typeof savedReportPinSpecSchema>

export const savedReportDisplaySchema = z.strictObject({
  view: z.enum(['table', 'chart']),
  pinned: z.boolean(),
  /** Set when the row only records a pin and is not a saved report itself. */
  pinOf: z
    .discriminatedUnion('type', [
      z.strictObject({ type: z.literal('report') }),
      z.strictObject({ type: z.literal('saved'), id: z.string().min(1) }),
    ])
    .optional(),
})
export type SavedReportDisplay = z.infer<typeof savedReportDisplaySchema>

export type SavedReportCheck<T> =
  | { data: T; definition: ReportDefinition; error: null }
  | { data: null; definition: null; error: string }

const refused = (error: string) => ({ data: null, definition: null, error })

function definitionFor(key: unknown): ReportDefinition | undefined {
  return typeof key === 'string' ? projectsReportRegistry.get(key) : undefined
}

/** Strict validation for writes: every part must be one the definition allows. */
export function checkSavedReportSpec(
  input: unknown
): SavedReportCheck<SavedReportSpec> {
  const parsed = savedReportSpecSchema.safeParse(input)
  if (!parsed.success)
    return refused(
      parsed.error.issues[0]?.message ?? 'The report query is invalid.'
    )
  const definition = definitionFor(parsed.data.key)
  if (!definition) return refused(`There is no report "${parsed.data.key}".`)
  const query = parseReportQuery(definition, parsed.data)
  if (query.error) return refused(query.error.message)
  return { data: parsed.data, definition, error: null }
}

export function checkSavedReportPinSpec(
  input: unknown
): SavedReportCheck<SavedReportPinSpec> {
  const parsed = savedReportPinSpecSchema.safeParse(input)
  if (!parsed.success) return refused('A pin names only its report.')
  const definition = definitionFor(parsed.data.key)
  if (!definition) return refused(`There is no report "${parsed.data.key}".`)
  return { data: parsed.data, definition, error: null }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/**
 * Removes the conditions a definition no longer allows. An `or` with an invalid
 * branch goes as a whole, since dropping one branch would silently narrow it.
 */
function pruneFilter(
  definition: ReportDefinition,
  input: unknown,
  dropped: string[]
): FilterNode | undefined {
  const node = record(input)
  if (Array.isArray(node.and)) {
    const children = node.and.flatMap(
      (child) => pruneFilter(definition, child, dropped) ?? []
    )
    return children.length ? { and: children } : undefined
  }
  if (Array.isArray(node.or)) {
    const before = dropped.length
    const children = node.or.flatMap(
      (child) => pruneFilter(definition, child, dropped) ?? []
    )
    return dropped.length === before && children.length
      ? { or: children }
      : undefined
  }
  const parsed = filterNodeSchema.safeParse(input)
  if (parsed.success && 'field' in parsed.data) {
    const { field, op } = parsed.data
    const filter = definition.filters.find((entry) => entry.key === field)
    if (filter?.operators.includes(op)) return parsed.data
  }
  dropped.push(
    typeof node.field === 'string' ? `filter "${node.field}"` : 'filters'
  )
  return undefined
}

export type SavedReportRead = {
  definition: ReportDefinition
  /** `null` when the saved scope can no longer be used. */
  spec: SavedReportSpec | null
  /** What was left out, in words; empty when the whole spec still validates. */
  dropped: string[]
}

/**
 * Lenient reading of a stored spec: keeps every part that still validates.
 * `null` when the report itself no longer exists.
 */
export function readSavedReportSpec(input: unknown): SavedReportRead | null {
  const stored = record(input)
  const definition = definitionFor(stored.key)
  if (!definition) return null
  const strict = checkSavedReportSpec(input)
  if (!strict.error) return { definition, spec: strict.data, dropped: [] }

  const dropped: string[] = []
  const accepts = (candidate: unknown): candidate is SavedReportSpec =>
    !checkSavedReportSpec(candidate).error

  const base = { key: definition.key, scope: stored.scope }
  const organization = { key: definition.key, scope: { type: 'organization' } }
  let spec: SavedReportSpec
  if (accepts(base)) spec = base
  else {
    dropped.push('scope')
    if (!accepts(organization))
      return { definition, spec: null, dropped: ['scope'] }
    spec = organization
  }

  const keep = (part: object, label: string) => {
    const candidate = { ...spec, ...part }
    if (accepts(candidate)) spec = candidate
    else dropped.push(label)
  }
  /** Keeps the entries of a list one at a time, naming each one refused. */
  const keepEach = <T>(
    name: 'group' | 'columns' | 'sort',
    label: (entry: T) => string
  ) => {
    const values = stored[name]
    if (values === undefined) return
    if (!Array.isArray(values)) {
      dropped.push(name)
      return
    }
    const kept: T[] = []
    for (const value of values as T[]) {
      if (accepts({ ...spec, [name]: [...kept, value] })) kept.push(value)
      else dropped.push(label(value))
    }
    if (kept.length) spec = { ...spec, [name]: kept } as SavedReportSpec
  }

  if (stored.timezone !== undefined)
    keep({ timezone: stored.timezone }, 'timezone')
  if (stored.period !== undefined) keep({ period: stored.period }, 'period')
  // Grouping decides which columns and sorts exist, so it is read first.
  keepEach<string>('group', (key) => `grouping "${key}"`)
  keepEach<string>('columns', (key) => `column "${key}"`)
  keepEach<{ field?: string }>('sort', (sort) => `sort "${sort?.field}"`)
  if (stored.filters !== undefined) {
    const filters = pruneFilter(definition, stored.filters, dropped)
    if (filters) keep({ filters }, 'filters')
  }

  const known = new Set(['key', 'scope', ...Object.keys(spec)])
  const expected = new Set(Object.keys(savedReportSpecSchema.shape))
  for (const name of Object.keys(stored))
    if (!known.has(name) && !expected.has(name)) dropped.push(`"${name}"`)

  return { definition, spec, dropped }
}
