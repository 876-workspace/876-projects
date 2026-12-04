'use client'

import type {
  ReportColumn,
  ReportDefinition,
  ReportResult,
} from '@876/projects/reports'

import { Card, CardContent } from '@/design-system/data/card'
import { HatchColumns } from '@/design-system/data/dashboard-charts/hatch-columns'
import { chartTone } from '@/design-system/primitives/tone'
import { currencyOf, formatCell } from './format'

const MAX_BARS = 20

function valueColumn(columns: readonly ReportColumn[]) {
  return (
    columns.find((column) => column.key === 'actual-cost-minor') ??
    columns.find((column) => column.aggregate === 'sum') ??
    columns.find(
      (column) =>
        (column.type === 'number' || column.type === 'percent') &&
        column.defaultVisible
    )
  )
}

function rowLabel(
  columns: readonly ReportColumn[],
  cells: ReportResult['rows'][number]['cells']
) {
  const named = columns.filter(
    (column) =>
      column.defaultVisible &&
      !column.aggregate &&
      !['number', 'percent', 'money'].includes(column.type) &&
      // A grouped ID column is named by its label column.
      !columns.some((other) => other.labelOf === column.key)
  )
  return named
    .slice(0, 3)
    .map((column) => formatCell(column, cells[column.key]))
    .join(' · ')
}

/** Columns of the report's first measure; money is drawn once per currency. */
export function ReportChart({
  definition,
  result,
}: {
  definition: ReportDefinition
  result: ReportResult
}) {
  const measure = valueColumn(result.columns)
  if (!measure) return null
  const dated = definition.columns[0]?.type === 'date'
  const currencies =
    measure.type === 'money'
      ? [...new Set(result.rows.map((row) => currencyOf(row.cells)))].filter(
          (currency): currency is string => currency !== null
        )
      : [null]

  return (
    <>
      {currencies.map((currency) => {
        const rows = result.rows.filter(
          (row) =>
            row.cells[measure.key] !== null &&
            row.cells[measure.key] !== undefined &&
            (currency === null || currencyOf(row.cells) === currency)
        )
        const shown = dated ? rows : rows.slice(0, MAX_BARS)
        if (shown.length === 0) return null
        const columns = shown.map((row, index) => ({
          key: String(index),
          label: rowLabel(result.columns, row.cells),
          values: [
            {
              name: measure.label,
              tone: chartTone(0),
              value: Number(row.cells[measure.key]),
              text: formatCell(measure, row.cells[measure.key], currency),
            },
          ],
        }))
        const title = currency
          ? `${measure.label} (${currency})`
          : measure.label
        return (
          <Card key={currency ?? 'all'}>
            <CardContent>
              <figure aria-label={`${title} chart`}>
                <figcaption className="text-fg-muted text-small mb-3">
                  {title}
                  {shown.length < rows.length
                    ? ` · first ${shown.length} of ${rows.length}`
                    : ''}
                </figcaption>
                <HatchColumns columns={columns} height={140} />
              </figure>
            </CardContent>
          </Card>
        )
      })}
    </>
  )
}
