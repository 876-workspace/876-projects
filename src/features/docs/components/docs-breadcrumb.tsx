import Link from 'next/link'

import type { DocsCrumb } from '../docs-catalog.js'

/** Docs ▸ Project ▸ product ▸ doc set. The last part is current when `currentLast`. */
export function DocsBreadcrumb({
  crumbs,
  currentLast = false,
}: {
  crumbs: readonly DocsCrumb[]
  currentLast?: boolean
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="text-fg-muted text-small min-w-0 truncate"
    >
      <ol className="flex min-w-0 items-center gap-1.5">
        {crumbs.map((crumb, index) => {
          const current = currentLast && index === crumbs.length - 1
          return (
            <li
              key={`${index}:${crumb.href}`}
              className="flex min-w-0 items-center gap-1.5"
            >
              {index > 0 ? <span aria-hidden="true">▸</span> : null}
              {current ? (
                <span aria-current="page" className="text-fg truncate">
                  {crumb.label}
                </span>
              ) : (
                <Link href={crumb.href} className="hover:text-fg truncate">
                  {crumb.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
