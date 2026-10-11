import Link from 'next/link'

import type { ReportPeriod, ReportKey } from '@/types/reporting'

import { reportHref } from '../report-query'
import { REPORT_LINKS } from '@/types/reporting'

const LINK_CLASS =
  'focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/**
 * Links between the report pages. The page being read renders as text with
 * `aria-current`, so the nav never offers a link to itself.
 */
export function ReportLinks({
  current,
  period,
  projectId,
}: {
  current: ReportKey | null
  period: ReportPeriod
  projectId?: string
}) {
  return (
    <nav
      aria-label="Reports"
      className="flex flex-wrap items-center gap-x-4 gap-y-1"
    >
      <Link
        href={
          projectId
            ? `/reports/delivery?projectId=${encodeURIComponent(projectId)}`
            : '/reports/delivery'
        }
        className={LINK_CLASS}
      >
        Delivery report library
      </Link>
      {REPORT_LINKS.map((link) =>
        link.key === current ? (
          <span
            key={link.key}
            aria-current="page"
            className="text-fg text-[12.5px] font-semibold"
          >
            {link.label}
          </span>
        ) : (
          <Link
            key={link.key}
            href={reportHref(link.href, period)}
            className={LINK_CLASS}
          >
            {link.label}
          </Link>
        )
      )}
    </nav>
  )
}
