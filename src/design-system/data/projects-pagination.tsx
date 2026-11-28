import Link from 'next/link'

import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

const PAGER_BUTTON =
  'border-line-strong text-fg hover:bg-hover focus-visible:ring-(--projects-focus) inline-flex size-control-sm items-center justify-center rounded-pill border bg-transparent transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40'

/**
 * Console-styled cursor pagination bar rendered below a list/table card:
 * quiet record count on the left and round Previous/Next cursor buttons on
 * the right. Single-page lists hide the buttons on phones.
 */
export function ProjectsPagination({
  countLabel,
  previousHref,
  nextHref,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  ariaLabel = 'Pagination',
  className,
}: {
  countLabel: string
  previousHref?: string | null
  nextHref?: string | null
  previousLabel?: string
  nextLabel?: string
  ariaLabel?: string
  className?: string
}) {
  const singlePage = !previousHref && !nextHref

  return (
    <nav
      aria-label={ariaLabel}
      data-slot="projects-pagination"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 pt-1',
        className
      )}
    >
      <p className="text-small text-fg-muted">{countLabel}</p>
      <div className={cn('flex items-center gap-2', singlePage && 'max-sm:hidden')}>
        {previousHref ? (
          <Link
            href={previousHref}
            aria-label={previousLabel}
            title={previousLabel}
            className={PAGER_BUTTON}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Link>
        ) : (
          <button
            type="button"
            disabled
            aria-label={previousLabel}
            className={PAGER_BUTTON}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
        )}
        {nextHref ? (
          <Link
            href={nextHref}
            aria-label={nextLabel}
            title={nextLabel}
            className={PAGER_BUTTON}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        ) : (
          <button
            type="button"
            disabled
            aria-label={nextLabel}
            className={PAGER_BUTTON}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
    </nav>
  )
}
