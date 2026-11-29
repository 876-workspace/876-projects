import { z } from 'zod'

import { reportSortSchema, type ReportDefinition } from './definition.js'
import { filterNodeSchema, parseReportQuery } from './query.js'
import type { ReportQuery } from './query.js'

export const REPORT_QUERY_PARAM = 'q'
export const REPORT_QUERY_MAX_CHARS = 8192

export type ReportQueryPatch = {
  columns?: string[]
  filters?: ReportQuery['filters']
  groupBy?: string[]
  sort?: ReportQuery['sort']
}

function toBase64Url(json: string): string {
  const binary = unescape(encodeURIComponent(json))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const pad = (4 - (padded.length % 4)) % 4
  const binary = atob(padded + '='.repeat(pad))
  return decodeURIComponent(
    binary
      .split('')
      .map((ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`)
      .join('')
  )
}

const reportQueryPatchSchema = z.object({
  columns: z.array(z.string().min(1)).optional(),
  filters: filterNodeSchema.optional(),
  groupBy: z.array(z.string().min(1)).optional(),
  sort: z.array(reportSortSchema).optional(),
})

export function encodeReportQuery(
  patch: ReportQueryPatch | Record<string, unknown>
): string {
  // Typed drilldown targets arrive as `Record<string, unknown>`; parsing
  // validates the known keys and strips the rest, so callers never cast.
  const parsed = reportQueryPatchSchema.safeParse(patch)
  if (!parsed.success) return ''
  if (Object.keys(parsed.data).length === 0) return ''
  return toBase64Url(JSON.stringify(parsed.data))
}

export function decodeReportQuery(
  raw: string | null | undefined,
  definition: ReportDefinition
): { value: ReportQueryPatch; notice: string | null } {
  if (!raw) return { value: {}, notice: null }
  if (raw.length > REPORT_QUERY_MAX_CHARS)
    return {
      value: {},
      notice: 'The saved customization is too large, so defaults were used.',
    }
  let parsed: unknown
  try {
    parsed = JSON.parse(fromBase64Url(raw))
  } catch {
    return {
      value: {},
      notice: 'The report customization in the URL is invalid, so defaults were used.',
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return {
      value: {},
      notice: 'The report customization in the URL is invalid, so defaults were used.',
    }
  const candidate = parsed as Record<string, unknown>
  const allowed = new Set(['columns', 'filters', 'groupBy', 'sort'])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key))
      return {
        value: {},
        notice: 'The report customization in the URL is invalid, so defaults were used.',
      }
  }
  const probe = parseReportQuery(definition, {
    period: { key: definition.period.default },
    columns: candidate.columns,
    filters: candidate.filters,
    groupBy: candidate.groupBy,
    sort: candidate.sort,
  })
  if (probe.error)
    return {
      value: {},
      notice: `The report customization in the URL is invalid (${probe.error.message}), so defaults were used.`,
    }
  const value: ReportQueryPatch = {}
  if (candidate.columns !== undefined) value.columns = probe.data.columns
  if (candidate.filters !== undefined) value.filters = probe.data.filters
  if (candidate.groupBy !== undefined) value.groupBy = probe.data.groupBy
  if (candidate.sort !== undefined) value.sort = probe.data.sort
  return { value, notice: null }
}

export type ReportUrlQuery = {
  period?: string
  from?: number
  to?: number
  asOf?: number
  patch?: ReportQueryPatch
}

export function buildReportSearchParams(input: {
  periodKey: string
  from?: number
  to?: number
  asOf?: number
  patch?: ReportQueryPatch
}): string {
  const params = new URLSearchParams()
  params.set('period', input.periodKey)
  if (input.from !== undefined) params.set('from', String(input.from))
  if (input.to !== undefined) params.set('to', String(input.to))
  if (input.asOf !== undefined) params.set('asOf', String(input.asOf))
  const q = encodeReportQuery(input.patch ?? {})
  if (q) params.set(REPORT_QUERY_PARAM, q)
  return params.toString()
}

export function parseReportSearchParams(
  search: URLSearchParams | Record<string, string | undefined>,
  definition: ReportDefinition
): { query: ReportQuery; notice: string | null } {
  const get = (key: string): string | undefined =>
    search instanceof URLSearchParams ? search.get(key) ?? undefined : search[key]
  const periodKey = get('period') ?? definition.period.default
  const fromRaw = get('from')
  const toRaw = get('to')
  const asOfRaw = get('asOf')
  const from = fromRaw !== undefined && fromRaw !== '' ? Number(fromRaw) : undefined
  const to = toRaw !== undefined && toRaw !== '' ? Number(toRaw) : undefined
  const asOf = asOfRaw !== undefined && asOfRaw !== '' ? Number(asOfRaw) : undefined
  const { value: patch, notice: patchNotice } = decodeReportQuery(
    get(REPORT_QUERY_PARAM),
    definition
  )
  const candidate: Record<string, unknown> = {
    period: {
      key: periodKey,
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
    },
    ...(asOf !== undefined ? { asOf } : {}),
    ...patch,
  }
  const parsed = parseReportQuery(definition, candidate)
  if (parsed.error) {
    const fallback = parseReportQuery(definition, {
      period: { key: definition.period.default },
    })
    return {
      query: fallback.data ?? {
        period: { key: definition.period.default },
        sort: definition.defaultSort,
      },
      notice: parsed.error.message,
    }
  }
  return { query: parsed.data, notice: patchNotice }
}
