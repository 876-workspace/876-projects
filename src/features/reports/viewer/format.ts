import type { CellValue, ReportColumn } from '@876/projects/reports'

import { formatDay, formatMoney } from '@/features/finance/format-money'

export function humanize(value: string): string {
  const text = value.replaceAll('-', ' ').replaceAll('_', ' ')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

export type Cells = Readonly<Record<string, CellValue>>

/** One value as text. A missing value is a dash, never a zero. */
export function formatCell(
  column: Pick<ReportColumn, 'type'>,
  value: CellValue | undefined,
  currency: string | null = null
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (column.type === 'money')
    return currency
      ? formatMoney(String(value), currency)
      : `${value} (no currency)`
  if (column.type === 'date') return formatDay(Number(value))
  if (column.type === 'percent') return `${Number(value)}%`
  if (column.type === 'enum') return humanize(String(value))
  return String(value)
}

export const currencyOf = (cells: Cells) =>
  typeof cells.currency === 'string' ? cells.currency : null

const text = (value: CellValue | undefined) =>
  typeof value === 'string' && value ? value : null

/** Where a cell drills down to, or `null` when it names no record. */
export function cellHref(columnKey: string, cells: Cells): string | null {
  const segment = (base: string, value: CellValue | undefined) => {
    const id = text(value)
    return id ? `${base}/${encodeURIComponent(id)}` : null
  }
  switch (columnKey) {
    case 'identifier':
      return segment('/issues', cells.identifier)
    case 'title':
      return segment('/issues', cells.identifier)
    case 'issue':
    case 'issue-label':
      return segment('/issues', cells.issue)
    case 'project':
    case 'project-name':
      return segment('/projects', cells.project)
    case 'goal-name':
    case 'goal-key':
      return segment('/goals', cells.goal)
    case 'run':
      return segment('/runs', cells.run)
    case 'id': {
      // Only execution rows have a bare ID worth opening: they carry a run.
      const id = text(cells.id)
      return id && 'run' in cells
        ? `/agents?session=${encodeURIComponent(id)}`
        : null
    }
    default:
      return null
  }
}

function duration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24)
    return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`
}

/** Totals a report returns that no column can be summed into. */
const FIGURES: Record<
  string,
  { label: string; format: (value: number) => string }
> = {
  'deployment-frequency': {
    label: 'Deploys per week',
    format: (value) => `${value.toFixed(1)} / wk`,
  },
  'lead-time': { label: 'Lead time to production', format: duration },
  'change-failure-rate': {
    label: 'Change failure rate',
    format: (value) => `${(value * 100).toFixed(1)}%`,
  },
  'time-to-restore': { label: 'Time to restore', format: duration },
}

export function extraFigure(key: string, value: CellValue | undefined) {
  const known = FIGURES[key]
  return {
    label: known?.label ?? humanize(key),
    value:
      typeof value !== 'number'
        ? '—'
        : known
          ? known.format(value)
          : String(value),
  }
}
