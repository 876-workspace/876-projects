import { SrTable } from '@/components/ui/dashboard/charts/sr-table'
import { HatchColumns } from '@/design-system/data/dashboard-charts/hatch-columns'
import { chartTone } from '@/design-system/primitives/tone'

import {
  measuredText,
  type HistoryColumn,
  type HistorySeries,
} from './usage-history-model'

const NO_USAGE = 'No usage'
const NOT_KNOWN = 'Not known'

/** `Other` is always the same quiet tone, whatever stands before it. */
const toneOf = (key: string, index: number) =>
  key === 'other' ? 'slate' : chartTone(index)

/** One stacked column per day or week. A table says the same to a screen reader. */
export function UsageHistoryChart({
  label,
  columns,
  series,
  currency,
  filling,
}: {
  label: string
  columns: readonly HistoryColumn[]
  series: readonly HistorySeries[]
  currency: string | null
  /** The last column is not over yet. */
  filling: boolean
}) {
  const text = (value: number | string | null) =>
    value === null ? NOT_KNOWN : measuredText(value, currency)
  const partOf = (column: HistoryColumn, key: string) =>
    column.parts.find((part) => part.key === key)
  return (
    <figure aria-label={label} className="m-0 flex min-w-0 flex-col gap-3">
      <HatchColumns
        stacked
        filling={filling}
        height={200}
        columns={columns.map((column) => ({
          key: column.key,
          label: column.label,
          tick: column.tick,
          empty: column.used ? NOT_KNOWN : NO_USAGE,
          values: series.flatMap(({ key, label: name }, index) => {
            const part = partOf(column, key)
            return !part || part.value === null
              ? []
              : [
                  {
                    name,
                    tone: toneOf(key, index),
                    // Only the height of the part. The text is the exact amount.
                    value: Number(part.value),
                    text: text(part.value),
                  },
                ]
          }),
        }))}
      />
      <ol
        aria-label="Groups, from the bottom of a column to its top"
        className="text-small text-fg-muted flex flex-wrap gap-x-4 gap-y-1"
      >
        {series.map(({ key, label: name }, index) => (
          <li
            key={key}
            data-tone={toneOf(key, index)}
            className="flex min-w-0 items-center gap-1.5"
          >
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px] bg-(--tone)"
            />
            <span className="truncate">{name}</span>
          </li>
        ))}
      </ol>
      <SrTable
        caption={label}
        columns={['Period', ...series.map((entry) => entry.label), 'Total']}
        rows={columns.map((column) => [
          column.label,
          ...series.map(({ key }) => {
            const part = partOf(column, key)
            return part ? text(part.value) : NO_USAGE
          }),
          column.used ? text(column.total) : NO_USAGE,
        ])}
      />
    </figure>
  )
}
