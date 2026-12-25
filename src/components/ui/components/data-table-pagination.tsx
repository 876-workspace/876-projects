'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { ChevronLeft, ChevronRight } from '../icons.js'
import { cn } from '../lib/utils.js'
import {
  DATA_TABLE_DEFAULT_LIMIT,
  DATA_TABLE_LIMIT_OPTIONS,
  type DataTableLimit,
} from '../lib/data-table-limit.js'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select.js'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveDataTableLimit` (a value).
export type { DataTableLimit } from '../lib/data-table-limit.js'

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

const PAGER_BUTTON =
  'border-line-strong text-fg hover:bg-hover focus-visible:ring-(--console-focus) inline-flex size-control-sm items-center justify-center rounded-pill border bg-transparent transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40'

/**
 * Pagination row rendered below a list/table surface (Console design): a
 * record count, a "Rows per page" select (desktop), and round Previous/Next
 * cursor buttons.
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

  if (hidden || (count === 0 && !hasBefore && !hasMore)) return null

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

  const previous = canGoPrevious ? (
    <Link
      href={hrefFor({ before: firstId ?? undefined, after: undefined })}
      role="button"
      aria-label="Previous"
      className={PAGER_BUTTON}
    >
      <ChevronLeft className="size-4" />
    </Link>
  ) : (
    <button
      type="button"
      disabled
      aria-label="Previous"
      className={PAGER_BUTTON}
    >
      <ChevronLeft className="size-4" />
    </button>
  )

  const next = canGoNext ? (
    <Link
      href={hrefFor({ after: lastId ?? undefined, before: undefined })}
      role="button"
      aria-label="Next"
      className={PAGER_BUTTON}
    >
      <ChevronRight className="size-4" />
    </Link>
  ) : (
    <button type="button" disabled aria-label="Next" className={PAGER_BUTTON}>
      <ChevronRight className="size-4" />
    </button>
  )

  const recordCount = `${count} ${count === 1 ? 'record' : 'records'}`
  const singlePage = !canGoPrevious && !canGoNext

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 py-3',
        className
      )}
    >
      <div className="flex items-center gap-4">
        <p className="text-small text-fg-muted">
          <span className="max-sm:hidden">Showing </span>
          {recordCount}
        </p>
        <div className="flex items-center gap-2 max-sm:hidden">
          <span className="text-small text-fg-muted">Rows per page</span>
          <Select value={String(limit)} onValueChange={handleLimitChange}>
            <SelectTrigger
              aria-label="Rows per page"
              size="sm"
              className="text-small w-20"
            >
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

      <div className={cn('flex gap-2', singlePage && 'max-sm:hidden')}>
        {previous}
        {next}
      </div>
    </div>
  )
}
