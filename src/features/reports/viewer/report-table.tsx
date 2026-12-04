'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LegacyColumnDef } from '@tanstack/react-table/legacy'
import type { SortingState } from '@tanstack/react-table'
import type {
  ReportColumn,
  ReportDefinition,
  ReportResult,
  ReportRow,
} from '@876/projects/reports'

import { DataTable } from '@/design-system/data/data-table'
import { cellHref, currencyOf, formatCell, type Cells } from './format'
import {
  activeGroup,
  changeQuery,
  viewerHref,
  visibleColumnKeys,
  type ViewerState,
} from './url-state'

const LINK_CLASS =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2'

function totalText(column: ReportColumn, totals: ReportResult['totals']) {
  const found = totals.filter((total) => column.key in total.cells)
  if (found.length === 0) return null
  return found
    .map((total) => formatCell(column, total.cells[column.key], total.currency))
    .join(' · ')
}

function sumOf(column: ReportColumn, rows: readonly ReportRow[]) {
  const values = rows.flatMap((row) => {
    const value = row.cells[column.key]
    return typeof value === 'number' ? [value] : []
  })
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null
}

/** One section per value of the first grouping, each with its subtotals. */
function sections(
  definition: ReportDefinition,
  result: ReportResult,
  group: readonly string[],
  summed: readonly ReportColumn[]
) {
  const first = group[0]!
  const labelKey =
    definition.columns.find((column) => column.labelOf === first)?.key ?? first
  const column = definition.columns.find((c) => c.key === labelKey)!
  const buckets = new Map<string, ReportRow[]>()
  for (const row of result.rows) {
    const key = String(row.cells[first] ?? '')
    buckets.set(key, [...(buckets.get(key) ?? []), row])
  }
  return [...buckets].map(([key, rows]) => ({
    key,
    label: formatCell(column, rows[0]!.cells[labelKey]),
    rows,
    badge: (
      <span className="text-fg-muted font-normal tabular-nums">
        {summed
          .map((c) => `${c.label} ${formatCell(c, sumOf(c, rows))}`)
          .join(' · ')}
      </span>
    ),
  }))
}

export function ReportTable({
  definition,
  state,
  result,
}: {
  definition: ReportDefinition
  state: ViewerState
  result: ReportResult
}) {
  const router = useRouter()
  const keys = visibleColumnKeys(definition, state.query)
  const columns = keys.flatMap(
    (key) => result.columns.find((column) => column.key === key) ?? []
  )
  const sorting: SortingState = result.context.sort.map((sort) => ({
    id: sort.field,
    desc: sort.direction === 'desc',
  }))

  const defs: LegacyColumnDef<ReportRow, unknown>[] = columns.map((column) => {
    const sorted = sorting.find((entry) => entry.id === column.key)
    const total = totalText(column, result.totals)
    return {
      id: column.key,
      accessorFn: (row: ReportRow) => row.cells[column.key],
      header: sorted
        ? `${column.label} ${sorted.desc ? '↓' : '↑'}`
        : column.label,
      enableSorting: column.sortable,
      meta: { align: column.align === 'right' ? 'right' : 'left' },
      ...(total === null ? {} : { footer: () => total }),
      cell: ({ row }: { row: { original: ReportRow } }) => {
        const cells: Cells = row.original.cells
        const text = formatCell(column, cells[column.key], currencyOf(cells))
        const href = cellHref(column.key, cells)
        return href && text !== '—' ? (
          <Link href={href} className={LINK_CLASS}>
            {text}
          </Link>
        ) : (
          text
        )
      },
    }
  })

  const group = activeGroup(definition, state.query)
  const summed = columns.filter(
    (column) => column.aggregate === 'sum' && column.type !== 'money'
  )
  // A subtotal over part of the rows would be wrong, so paged results have none.
  const grouped =
    group.length > 1 &&
    summed.length > 0 &&
    !result.hasMore &&
    state.cursor === null

  return (
    <DataTable
      card
      caption={definition.name}
      columns={defs}
      data={result.rows}
      groups={grouped ? sections(definition, result, group, summed) : undefined}
      phoneLayout="scroll"
      showFooter={result.totals.length > 0}
      footerSummary={
        columns[0] && totalText(columns[0], result.totals) === null
          ? 'Total'
          : undefined
      }
      manualSorting
      sorting={sorting}
      onSortingChange={(updater) => {
        const next = typeof updater === 'function' ? updater(sorting) : updater
        // Clearing a sort flips it instead: the default would look unchanged.
        const entry = next[0]
          ? next[0]
          : sorting[0]
            ? { id: sorting[0].id, desc: !sorting[0].desc }
            : null
        if (!entry) return
        router.push(
          viewerHref(
            definition.key,
            changeQuery(definition, state, {
              sort: [
                { field: entry.id, direction: entry.desc ? 'desc' : 'asc' },
              ],
            })
          ),
          { scroll: false }
        )
      }}
    />
  )
}
