import {
  availableColumns,
  matchesFilter,
  REPORT_MAX_LIMIT,
  type CellValue,
  type NormalizedReportQuery,
  type ReportColumn,
  type ReportDefinition,
  type ReportResult,
  type ReportSort,
  type ReportTotals,
} from '@876/projects/reports'

import type { ReportCells, ReportData } from './executors/types.js'

const numeric = (value: CellValue | undefined) =>
  typeof value === 'number' ? value : null

/** Sums one column; `null` when no row has a value, never a made-up zero. */
function sumColumn(
  column: ReportColumn,
  rows: readonly ReportCells[]
): CellValue {
  if (column.type === 'money') {
    const values = rows.flatMap((row) => {
      const value = row[column.key]
      return typeof value === 'string' ? [BigInt(value)] : []
    })
    return values.length === 0
      ? null
      : String(values.reduce((sum, value) => sum + value, 0n))
  }
  const values = rows.flatMap((row) => numeric(row[column.key]) ?? [])
  if (values.length === 0) return rows.length === 0 ? 0 : null
  return values.reduce((sum, value) => sum + value, 0)
}

function groupRows(
  definition: ReportDefinition,
  group: readonly string[],
  rows: readonly ReportCells[]
): ReportCells[] {
  const columns = availableColumns(definition, group)
  const buckets = new Map<string, ReportCells[]>()
  for (const row of rows) {
    const key = JSON.stringify(group.map((field) => row[field] ?? null))
    const bucket = buckets.get(key)
    if (bucket) bucket.push(row)
    else buckets.set(key, [row])
  }
  return [...buckets.values()].map((bucket) =>
    Object.fromEntries(
      columns.map((column) => [
        column.key,
        column.aggregate === 'sum'
          ? sumColumn(column, bucket)
          : (bucket[0]![column.key] ?? null),
      ])
    )
  )
}

function compareCells(
  column: ReportColumn,
  left: CellValue,
  right: CellValue
): number {
  if (column.type === 'money') {
    const difference = BigInt(left as string) - BigInt(right as string)
    return difference === 0n ? 0 : difference > 0n ? 1 : -1
  }
  if (typeof left === 'number' && typeof right === 'number') return left - right
  return String(left).localeCompare(String(right), 'en', { numeric: true })
}

/** Sorts rows; empty values come last in either direction. */
function sortRows(
  definition: ReportDefinition,
  sort: readonly ReportSort[],
  rows: readonly ReportCells[]
): ReportCells[] {
  const columns = new Map(
    definition.columns.map((column) => [column.key, column])
  )
  return [...rows].sort((a, b) => {
    for (const { field, direction } of sort) {
      const left = a[field] ?? null
      const right = b[field] ?? null
      if (left === right) continue
      if (left === null) return 1
      if (right === null) return -1
      const difference = compareCells(columns.get(field)!, left, right)
      if (difference !== 0)
        return direction === 'asc' ? difference : -difference
    }
    return 0
  })
}

function totalsOf(
  definition: ReportDefinition,
  data: ReportData,
  rows: readonly ReportCells[]
): ReportTotals[] {
  const summed = definition.columns.filter(
    (column) => column.aggregate === 'sum'
  )
  const money = definition.columns.filter((column) => column.type === 'money')
  const cells = (
    columns: readonly ReportColumn[],
    found: readonly ReportCells[]
  ) =>
    Object.fromEntries(
      columns.map((column) => [column.key, sumColumn(column, found)])
    )

  // Amounts in different currencies are never added together.
  if (money.length > 0) {
    const currencies = new Map<string | null, ReportCells[]>()
    for (const row of rows) {
      const currency = typeof row.currency === 'string' ? row.currency : null
      currencies.set(currency, [...(currencies.get(currency) ?? []), row])
    }
    return [...currencies].map(([currency, found]) => ({
      currency,
      cells: cells([...money, ...summed], found),
    }))
  }

  const merged = { ...cells(summed, rows), ...data.totals?.(rows) }
  return Object.keys(merged).length > 0
    ? [{ currency: null, cells: merged }]
    : []
}

export function encodeCursor(offset: number): string {
  return Buffer.from(String(offset)).toString('base64url')
}

export function decodeCursor(cursor: string): number | null {
  const text = Buffer.from(cursor, 'base64url').toString()
  return /^\d{1,9}$/.test(text) ? Number(text) : null
}

/**
 * Filters, groups, sorts, totals and pages an executor's base rows. With
 * `page: null` every matching row is returned.
 */
export function shapeReport(
  definition: ReportDefinition,
  query: NormalizedReportQuery,
  data: ReportData,
  page: { offset: number } | null
): Pick<
  ReportResult,
  | 'columns'
  | 'rows'
  | 'totals'
  | 'warnings'
  | 'totalCount'
  | 'hasMore'
  | 'nextCursor'
> {
  const { filters, group, sort } = query
  // `record` and `release-unit` select what an executor loads; the rows carry
  // the selected value, so the same tree still applies here.
  const matching = filters
    ? data.rows.filter((row) => matchesFilter(filters, row))
    : data.rows
  const shaped = definition.groupings
    ? groupRows(definition, group, matching)
    : matching
  const sorted = sortRows(definition, sort, shaped)

  const available = availableColumns(definition, group)
  const columns = query.columns
    ? query.columns.map((key) =>
        available.find((column) => column.key === key)!
      )
    : [...available]

  const offset = page?.offset ?? 0
  const limit = page ? (query.limit ?? REPORT_MAX_LIMIT) : sorted.length
  const end = offset + limit
  const hasMore = end < sorted.length

  return {
    columns,
    rows: sorted.slice(offset, end).map((row) => ({
      cells: Object.fromEntries(
        columns.map((column) => [column.key, row[column.key] ?? null])
      ),
    })),
    totals: totalsOf(definition, data, matching),
    warnings: data.warnings ?? [],
    totalCount: sorted.length,
    hasMore,
    nextCursor: hasMore ? encodeCursor(end) : null,
  }
}
