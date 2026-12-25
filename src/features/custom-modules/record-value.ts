const EMPTY = '—'

/** A module field's value as plain text. */
export function formatRecordValue(
  value: string | string[] | number | boolean | null | undefined
): string {
  if (value === null || value === undefined || value === '') return EMPTY
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.length ? value.join(', ') : EMPTY
  return String(value)
}
