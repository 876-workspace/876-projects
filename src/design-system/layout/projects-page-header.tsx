import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { ChevronRightIcon } from '@/components/ui/icons'

export type ProjectsBreadcrumb = { label: string; href?: string }

/**
 * Projects page header: an optional breadcrumb trail, one strong title, a
 * quiet description, and the page's actions on the header's bottom edge at
 * the right (stacked under the title on phones).
 *
 * Pass `breadcrumbs` for the trail (parent → current, the last item is the
 * current location). `eyebrow` remains for free-form context above the
 * title and renders in the same quiet style.
 */
export function ProjectsPageHeader({
  breadcrumbs,
  eyebrow,
  title,
  description,
  search,
  actions,
  phoneCollapse,
}: {
  breadcrumbs?: readonly ProjectsBreadcrumb[]
  eyebrow?: ReactNode
  title: string
  description?: ReactNode
  /** Optional single search field aligned with the header actions. */
  search?: ReactNode
  actions?: ReactNode
  /** Controls whether PhoneTitleBar collapses this heading on scroll. */
  phoneCollapse?: 'on' | 'off'
}) {
  return (
    <header className="projects-page-header">
      <div className="min-w-0 flex-1">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="projects-breadcrumb">
            {breadcrumbs.map((crumb, index) => {
              const last = index === breadcrumbs.length - 1
              return (
                <Fragment key={`${crumb.label}-${index}`}>
                  {index > 0 ? (
                    <ChevronRightIcon
                      aria-hidden="true"
                      className="size-3 shrink-0 opacity-70"
                    />
                  ) : null}
                  {crumb.href && !last ? (
                    <Link href={crumb.href} className="truncate">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      aria-current={last ? 'page' : undefined}
                      className="truncate"
                    >
                      {crumb.label}
                    </span>
                  )}
                </Fragment>
              )
            })}
          </nav>
        ) : eyebrow ? (
          <div className="projects-breadcrumb">{eyebrow}</div>
        ) : null}
        <h1
          className="projects-page-title"
          data-phone-collapse={phoneCollapse}
        >
          {title}
        </h1>
        {description ? (
          <p className="projects-page-description">{description}</p>
        ) : null}
      </div>
      {search || actions ? (
        <div className="projects-page-actions">
          {search ? (
            <div className="w-full min-w-0 sm:w-64">{search}</div>
          ) : null}
          {actions}
        </div>
      ) : null}
    </header>
  )
}
