/**
 * Pure `?limit=` validation, kept out of `./components/data-table-pagination.tsx`
 * (a `'use client'` module) so server components can call it directly. Every
 * export of a client module is a client reference at the framework boundary
 * — even a plain function — so a server page importing `resolveDataTableLimit`
 * from the client file throws at runtime. Import from here in server code;
 * the client pagination component re-exports the same values for convenience.
 */
export const DATA_TABLE_LIMIT_OPTIONS = [10, 20, 50, 100] as const
export type DataTableLimit = (typeof DATA_TABLE_LIMIT_OPTIONS)[number]

export const DATA_TABLE_DEFAULT_LIMIT: DataTableLimit = 20

/** Validate an untrusted `?limit=` value to one of the supported page sizes. */
export function resolveDataTableLimit(
  value: string | number | undefined
): DataTableLimit {
  const parsed = typeof value === 'number' ? value : Number(value)
  return (DATA_TABLE_LIMIT_OPTIONS as readonly number[]).includes(parsed)
    ? (parsed as DataTableLimit)
    : DATA_TABLE_DEFAULT_LIMIT
}
