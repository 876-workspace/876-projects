import type { ReportResult } from './result.js'

function escapeField(value: string): string {
  if (
    value.includes('"') ||
    value.includes(',') ||
    value.includes('\n') ||
    value.includes('\r')
  )
    return `"${value.replace(/"/g, '""')}"`
  return value
}

function isPlainNumericText(value: string): boolean {
  return /^-?\d+(?:\.\d+)?$/.test(value)
}

function cellToString(
  value: string | number | boolean | null,
  columnType: string | undefined
): string {
  if (value === null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return String(value)
  // Formula injection is a property of the text, not the column: a money or
  // number column carrying a non-numeric string must still be neutralized.
  // Plain numeric text (including negative amounts) stays untouched so
  // spreadsheets keep summing it.
  if (columnType === undefined) return neutralizeFormula(value)
  if (
    columnType === 'money' ||
    columnType === 'number' ||
    columnType === 'percent'
  )
    return isPlainNumericText(value) ? value : neutralizeFormula(value)
  return neutralizeFormula(value)
}

function neutralizeFormula(value: string): string {
  if (
    value.length > 0 &&
    (value[0] === '=' || value[0] === '+' || value[0] === '-' || value[0] === '@')
  )
    return `'${value}`
  return value
}

export function toCsv(result: ReportResult): string {
  const types = new Map(result.columns.map((column) => [column.key, column.type]))
  const header = result.columns.map((column) => escapeField(column.label))
  const lines = [header.join(',')]
  for (const row of result.rows) {
    lines.push(
      result.columns
        .map((column) =>
          escapeField(cellToString(row.cells[column.key] ?? null, types.get(column.key)))
        )
        .join(',')
    )
  }
  return lines.join('\r\n') + '\r\n'
}
