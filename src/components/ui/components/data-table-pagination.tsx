'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { cn } from '../lib/utils.js'
import {
  DATA_TABLE_DEFAULT_LIMIT,
  DATA_TABLE_LIMIT_OPTIONS,
  type DataTableLimit,
} from '../lib/data-table-limit.js'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveDataTableLimit` (a value).
export type { DataTableLimit } from '../lib/data-table-limit.js'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select.js'
import { buttonVariants } from './button.js'

export type DataTablePaginationProps = {
  /** First row's cursor id on the current page, for the Previous link. */
  firstId: string | null
  /** Last row's cursor id on the current page, for the Next link. */
  lastId: string | null
  /** Whether a page after this one exists. */
  hasMore: boolean
  /** Rows rendered on the current page, for the "N records" caption. */
  count: number
  /** Current page size. Resolved server-side from `?limit=`. */
  limit?: DataTableLimit
  /** Hide the caption/footer entirely (e.g. while a search is active). */
  hidden?: boolean
  className?: string
}

/**
 * Standard footer for every Console list built on `DataTable`: a record
 * count, Previous/Next cursor navigation, and a "Rows per page" select.
 * Self-contained — it reads/writes the URL itself (`after`/`before`/`limit`),
 * the same self-contained shape as `CursorPagination`. Changing the page size
 * sets `limit` and clears both cursors, since a different page size starts a
 * fresh first page.
 */
export function DataTablePagination({
  firstId,
  lastId,
  hasMore,
  count,
  limit = DATA_TABLE_DEFAULT_LIMIT,
  hidden = false,
  className,
}: DataTablePaginationProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const hasBefore = Boolean(
    searchParams.get('after') || searchParams.get('before')
  )
  const canGoPrevious = hasBefore && Boolean(firstId)
  const canGoNext = hasMore && Boolean(lastId)

  if (hidden) return null

  function hrefFor(params: Record<string, string | undefined>): string {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) next.delete(key)
      else next.set(key, value)
    }
    return `${pathname}?${next.toString()}`
  }

  function handleLimitChange(nextLimit: string | null) {
    if (!nextLimit) return

    const params = new URLSearchParams(searchParams.toString())
    params.set('limit', nextLimit)
    params.delete('after')
    params.delete('before')
    router.replace(`${pathname}?${params.toString()}`)
  }

  // The footer sits on the page canvas below the table card — not inside
  // it — so it carries no top border or inset of its own.
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 py-3',
        className
      )}
    >
      <div className="flex items-center gap-2">
        <p className="text-muted-foreground text-xs">
          {count} {count === 1 ? 'record' : 'records'}
        </p>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground text-xs">Rows per page</span>
          <Select
            value={String(limit)}
            onValueChange={handleLimitChange}
          >
            <SelectTrigger size="sm" className="h-7 w-[4.5rem] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DATA_TABLE_LIMIT_OPTIONS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex gap-2">
        {canGoPrevious ? (
          <Link
            href={hrefFor({ before: firstId ?? undefined, after: undefined })}
            role="button"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Previous
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Previous
          </button>
        )}
        {canGoNext ? (
          <Link
            href={hrefFor({ after: lastId ?? undefined, before: undefined })}
            role="button"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Next
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Next
          </button>
        )}
      </div>
    </div>
  )
}
