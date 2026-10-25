import 'server-only'

import { toCsv } from '@876/projects/shared/reports/csv'
import type { ReportQuery } from '@876/projects/shared/reports/query'
import { parseReportQuery } from '@876/projects/shared/reports/query'
import type { ReportResult } from '@876/projects/shared/reports/result'
import { parseReportSearchParams } from '@876/projects/shared/reports/url'

import { financeReportRegistry } from './registry.js'

export const REPORT_EXPORT_ROW_CAP = 10_000
const REPORT_EXPORT_PAGE_LIMIT = 500

export type ReportExportError = { code: string; message: string }

export type ReportExportOutcome =
  | { csv: string; filename: string }
  | { error: ReportExportError; status: number }

/**
 * The report execution transport, satisfied by any tier's typed reports
 * client (`billing.reports` of the session, service, or integration
 * entrypoint). The helper owns paging and CSV shaping only; authorization
 * and execution stay in the owning service.
 */
export type ReportRunTransport = {
  run: (
    key: string,
    query: ReportQuery
  ) => Promise<{
    data: ReportResult | null
    error: ReportExportError | null
  }>
}

export type SavedReportSpecTransport = {
  retrieve: (id: string) => Promise<{
    data: {
      baseReportKey: string
      baseReportVersion: number
      config: ReportQuery
    } | null
    error: ReportExportError | null
  }>
}

const TOO_LARGE: ReportExportError = {
  code: 'reports/export-too-large',
  message:
    'The report export exceeds the 10,000 row limit. Narrow the period or filters.',
}

type CollectedPages =
  | { data: ReportResult; error: null }
  | { data: null; error: ReportExportError }

/**
 * Pages a report to the export cap through opaque cursors. The merged result
 * keeps the first page's report metadata, context, and columns, so the CSV
 * reflects the executed query rather than placeholder values. Past the cap
 * the export fails instead of truncating silently.
 */
async function collectReportPages(
  transport: ReportRunTransport,
  key: string,
  query: ReportQuery
): Promise<CollectedPages> {
  const rows: ReportResult['rows'] = []
  let first: ReportResult | null = null
  let cursor: string | undefined
  for (;;) {
    const out = await transport.run(key, {
      ...query,
      limit: REPORT_EXPORT_PAGE_LIMIT,
      ...(cursor ? { startingAfter: cursor } : {}),
    })
    if (out.error || !out.data) {
      return {
        data: null,
        error: {
          code: out.error?.code ?? 'reports/unavailable',
          message: out.error?.message ?? 'The report could not be run.',
        },
      }
    }
    first ??= out.data
    rows.push(...out.data.rows)
    if (rows.length > REPORT_EXPORT_ROW_CAP)
      return { data: null, error: TOO_LARGE }
    if (!out.data.hasMore || !out.data.nextCursor) break
    cursor = out.data.nextCursor
  }
  if (first === null) {
    return {
      data: null,
      error: {
        code: 'reports/unavailable',
        message: 'The report could not be run.',
      },
    }
  }
  return { data: { ...first, rows, hasMore: false }, error: null }
}

export async function exportSystemReportCsv(
  transport: ReportRunTransport,
  key: string,
  raw: Record<string, string>
): Promise<ReportExportOutcome> {
  const definition = financeReportRegistry.get(key)
  if (!definition)
    return {
      error: {
        code: 'reports/report-not-found',
        message: 'The requested report was not found.',
      },
      status: 404,
    }
  const { query, notice } = parseReportSearchParams(
    new URLSearchParams(raw),
    definition
  )
  if (notice)
    return {
      error: { code: 'reports/invalid-query', message: notice },
      status: 422,
    }
  const collected = await collectReportPages(transport, key, query)
  if (collected.error) return { error: collected.error, status: 422 }
  return { csv: toCsv(collected.data), filename: `${key}.csv` }
}

export async function exportSavedReportCsv(
  transport: ReportRunTransport,
  savedApi: SavedReportSpecTransport,
  id: string
): Promise<ReportExportOutcome> {
  const saved = await savedApi.retrieve(id)
  if (saved.error || !saved.data) {
    const code = saved.error?.code ?? 'reports/unavailable'
    return {
      error: {
        code,
        message:
          saved.error?.message ?? 'The saved report could not be loaded.',
      },
      status: code === 'reports/saved-report-not-found' ? 404 : 422,
    }
  }
  const definition = financeReportRegistry.get(saved.data.baseReportKey)
  if (!definition)
    return {
      error: {
        code: 'reports/saved-report-degraded',
        message: 'The base report no longer exists (field: baseReportKey).',
      },
      status: 422,
    }
  // The export reruns the stored spec directly instead of going through the
  // saved-run endpoint, so it applies the same degradation checks the viewer
  // does rather than exporting a stale configuration.
  if (saved.data.baseReportVersion !== definition.version)
    return {
      error: {
        code: 'reports/saved-report-degraded',
        message: `The base report "${saved.data.baseReportKey}" is now version ${definition.version} (field: baseReportVersion).`,
      },
      status: 422,
    }
  const parsed = parseReportQuery(definition, saved.data.config)
  if (parsed.error)
    return {
      error: {
        code: 'reports/saved-report-degraded',
        message: `The saved configuration no longer validates: ${parsed.error.message} (field: ${parsed.error.param ?? 'config'}).`,
      },
      status: 422,
    }
  const collected = await collectReportPages(
    transport,
    saved.data.baseReportKey,
    parsed.data
  )
  if (collected.error) return { error: collected.error, status: 422 }
  return {
    csv: toCsv(collected.data),
    filename: `${saved.data.baseReportKey}.csv`,
  }
}
