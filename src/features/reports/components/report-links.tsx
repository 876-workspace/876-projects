import Link from 'next/link'

import type { ReportPeriod, ReportKey } from '@/types/reporting'

import { reportHref } from '../report-query.js'
import { REPORT_LINKS } from '@/types/reporting'

const LINK_CLASS =
  'text-fg-muted hover:text-fg hover:bg-hover focus-visible:outline-info rounded-pill inline-flex items-center px-3 py-1 text-small font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2'

const CURRENT_CLASS =
  'bg-raised text-fg border-line rounded-pill inline-flex items-center border px-3 py-1 text-small font-medium whitespace-nowrap shadow-(--console-shadow-control)'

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
      className="border-divider flex items-center gap-1 overflow-x-auto border-b pb-3"
    >
      <Link
        href={
          projectId
            ? `/reports/runs?projectId=${encodeURIComponent(projectId)}`
            : '/reports/runs'
        }
        className={LINK_CLASS}
      >
        Run report library
      </Link>
      {REPORT_LINKS.map((link) =>
        link.key === current ? (
          <span key={link.key} aria-current="page" className={CURRENT_CLASS}>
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
