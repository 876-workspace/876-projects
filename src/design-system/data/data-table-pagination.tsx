'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { cn } from '@/lib/utils'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import {
  DATA_TABLE_DEFAULT_LIMIT,
  DATA_TABLE_LIMIT_OPTIONS,
  resolveDataTableLimit,
  type DataTableLimit,
} from '@/components/ui/lib/data-table-limit'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/design-system/forms/select'
import { ListFooter } from '@/design-system/layout/list-footer'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveDataTableLimit` (a value).
export type { DataTableLimit } from '@/components/ui/lib/data-table-limit'

export type DataTablePaginationProps = {
  /** First row's cursor id on the current page, for the Previous link. */
  firstId?: string | null
  /** Last row's cursor id on the current page, for the Next link. */
  lastId?: string | null
  /** Whether a page after this one exists. */
  hasMore?: boolean
  /** Rows rendered on the current page, for the "N records" caption. */
  count?: number
  /** Current page size. Resolved server-side from `?limit=`. */
  limit?: DataTableLimit
  /** Hide the caption/footer entirely (e.g. while a search is active). */
  hidden?: boolean
  /** Explicit URL mode for routes using non-standard cursor params. */
  previousHref?: string | null
  nextHref?: string | null
  countLabel?: string
  previousLabel?: string
  nextLabel?: string
  ariaLabel?: string
  /** Show the "N records" caption. A list that states its count in its header turns it off. */
  showCount?: boolean
  /**
   * The rows are still being read: Previous and Next are disabled, Rows per
   * page shows the value in the URL, and only the count is a placeholder.
   */
  pending?: boolean
  className?: string
}

const PAGER_BUTTON =
  'border-line-strong text-fg hover:bg-hover focus-visible:ring-(--console-focus) inline-flex size-control-sm cursor-pointer items-center justify-center rounded-pill border bg-transparent transition-colors outline-none focus-visible:ring-2 disabled:cursor-default disabled:pointer-events-none disabled:opacity-40'

/**
 * Pagination row rendered immediately below a list/table surface: a record count, a "Rows
 * per page" select, and round Previous/Next cursor buttons, as in the
 * reference pager. Self-contained — it reads/writes the URL itself
 * (`starting_after`/`ending_before`/`limit`), or accepts explicit `previousHref`/`nextHref`
 * links for routes that build their own cursor URLs.
 */
export function DataTablePagination({
  firstId = null,
  lastId = null,
  hasMore = false,
  count = 0,
  limit: givenLimit,
  pending = false,
  hidden = false,
  previousHref,
  nextHref,
  countLabel,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  ariaLabel = 'Pagination',
  showCount = true,
  className,
}: DataTablePaginationProps) {
  const router = useRouter()
  const compact = useIsCompact()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const explicitMode =
    previousHref !== undefined ||
    nextHref !== undefined ||
    countLabel !== undefined

  const hasBefore = explicitMode
    ? Boolean(previousHref)
    : Boolean(
        searchParams.get('starting_after') || searchParams.get('ending_before')
      )
  const canGoPrevious = explicitMode
    ? Boolean(previousHref)
    : hasBefore && Boolean(firstId)
  const canGoNext = explicitMode
    ? Boolean(nextHref)
    : hasMore && Boolean(lastId)
  const limit =
    givenLimit ??
    (pending
      ? resolveDataTableLimit(searchParams.get('limit') ?? undefined)
      : DATA_TABLE_DEFAULT_LIMIT)

  if (
    hidden ||
    (!pending && !explicitMode && count === 0 && !hasBefore && !hasMore)
  )
    return null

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
    params.delete('starting_after')
    params.delete('ending_before')
    router.replace(`${pathname}?${params.toString()}`)
  }

  const prevUrl = explicitMode
    ? (previousHref ?? '')
    : hrefFor({
        ending_before: firstId ?? undefined,
        starting_after: undefined,
      })
  const nextUrl = explicitMode
    ? (nextHref ?? '')
    : hrefFor({
        starting_after: lastId ?? undefined,
        ending_before: undefined,
      })

  const previous = canGoPrevious ? (
    <Link
      href={prevUrl}
      role="button"
      aria-label={previousLabel}
      className={PAGER_BUTTON}
    >
      <ChevronLeft className="size-4" />
    </Link>
  ) : (
    <button
      type="button"
      disabled
      aria-label={previousLabel}
      className={PAGER_BUTTON}
    >
      <ChevronLeft className="size-4" />
    </button>
  )
  const next = canGoNext ? (
    <Link
      href={nextUrl}
      role="button"
      aria-label={nextLabel}
      className={PAGER_BUTTON}
    >
      <ChevronRight className="size-4" />
    </Link>
  ) : (
    <button
      type="button"
      disabled
      aria-label={nextLabel}
      className={PAGER_BUTTON}
    >
      <ChevronRight className="size-4" />
    </button>
  )
  const recordCount = `${count} ${count === 1 ? 'record' : 'records'}`
  // One page of results needs no paging buttons on a phone.
  const singlePage = !canGoPrevious && !canGoNext
  if (!showCount && compact && singlePage) return null

  return (
    <ListFooter
      role="navigation"
      aria-label={ariaLabel}
      className={cn('flex items-center justify-between gap-3', className)}
    >
      <div className="flex items-center gap-4">
        {showCount && pending ? (
          // About the width of "Showing 20 records", so nothing beside it moves.
          <Skeleton className="h-4 w-30" />
        ) : showCount ? (
          <p className="text-small text-fg-muted">
            {countLabel ?? (
              <>
                {compact ? null : <span>Showing </span>}
                {recordCount}
              </>
            )}
          </p>
        ) : null}
        {explicitMode || compact ? null : (
          <div className="flex items-center gap-2">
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
        )}
      </div>

      {compact && singlePage ? null : (
        <div className="flex gap-2">
          {previous}
          {next}
        </div>
      )}
    </ListFooter>
  )
}
