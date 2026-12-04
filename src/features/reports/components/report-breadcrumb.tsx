import Link from 'next/link'

import { ChevronRight } from '@/components/ui/icons'
import { PageBack } from '@/design-system/layout/page'

export type ReportBreadcrumbProps = {
  current: string
  parentLabel?: string
  parentHref?: string
}

/**
 * Title-row breadcrumb for report sub-pages: desktop inline trail (`Reports / Current`)
 * paired with Console's phone `PageBack` button.
 */
export function ReportBreadcrumb({
  current,
  parentLabel = 'Reports',
  parentHref = '/reports',
}: ReportBreadcrumbProps) {
  return (
    <>
      <PageBack href={parentHref} label={parentLabel} />
      <nav
        aria-label="Breadcrumb"
        className="text-fg-muted text-caption flex items-center gap-1.5 font-medium max-md:hidden"
      >
        <Link
          href={parentHref}
          className="hover:text-fg focus-visible:outline-info rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {parentLabel}
        </Link>
        <ChevronRight aria-hidden="true" className="text-fg-faint size-3.5" />
        <span aria-current="page" className="text-fg">
          {current}
        </span>
      </nav>
    </>
  )
}
