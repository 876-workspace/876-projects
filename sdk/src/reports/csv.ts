import type { CellValue, ReportResult } from './result.js'

const FORMULA_LEAD = new Set(['=', '+', '-', '@'])

// Formula injection is a property of the text, so every column is guarded;
// plain numeric text (including negative amounts) stays summable.
function guard(value: string): string {
  if (value.length === 0 || /^-?\d+(\.\d+)?$/.test(value)) return value
  const unsafe =
    /^[\t\r\n]/.test(value) || FORMULA_LEAD.has(value.trimStart().charAt(0))
  return unsafe ? `'${value}` : value
}

function field(value: CellValue): string {
  if (value === null) return ''
  const text = typeof value === 'string' ? guard(value) : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function reportToCsv(
  result: Pick<ReportResult, 'columns' | 'rows'>
): string {
  const lines = [
    result.columns.map((column) => field(column.label)).join(','),
    ...result.rows.map((row) =>
      result.columns
        .map((column) => field(row.cells[column.key] ?? null))
        .join(',')
    ),
  ]
  return `${lines.join('\r\n')}\r\n`
}
