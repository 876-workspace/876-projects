import Link from 'next/link'

import { docsProductHref, type DocsTab } from '../docs-catalog.js'
import { DocsSearchForm } from './docs-shell.js'

const crumbLink =
  'hover:text-fg focus-visible:outline-info truncate rounded-sm focus-visible:outline-2'

/**
 * The one header line of a Docs reader page (D03): `Docs / product / set ▾`
 * on the left, search and, for maintainers, `Maintain` on the right. Replaces
 * the Project tabs, the app breadcrumb, the Docs breadcrumb and the doc-set
 * tab row. The set switcher lists the product's sets in `DOCS_SETS` order.
 */
export function DocsReaderHeader({
  base,
  projectName,
  product,
  current,
  sets,
  canMaintain,
  query = '',
}: {
  /** The Project's Docs home (`/projects/{id}/docs`). */
  base: string
  projectName: string
  /** Null: the set belongs to the Project itself. */
  product: { key: string; name: string } | null
  /** The doc set or view being read; null on a product's own page. */
  current: { key: string; label: string } | null
  /** The doc sets to switch between; one or none shows a plain label. */
  sets: readonly DocsTab[]
  /** Viewers with `docs.maintain` (D04); the same check as the Maintain toggle. */
  canMaintain: boolean
  query?: string
}) {
  return (
    <header
      data-docs-reader-header=""
      className="border-line flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-3"
    >
      <nav
        aria-label="Docs location"
        className="text-fg-muted text-small flex min-w-0 items-center gap-1.5"
      >
        <Link href={base} className={crumbLink}>
          Docs
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href={product ? docsProductHref(base, product.key) : base}
          className={`${crumbLink} ${current ? '' : 'text-fg'}`}
          aria-current={current ? undefined : 'page'}
        >
          {product?.name ?? projectName}
        </Link>
        {current ? (
          <>
            <span aria-hidden="true">/</span>
            <DocsSetSwitcher current={current} sets={sets} />
          </>
        ) : null}
      </nav>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-3 sm:flex-none">
        <DocsSearchForm base={base} query={query} />
        {canMaintain ? (
          <Link
            href={`${base}/maintain`}
            className="text-fg-muted text-small hover:text-fg focus-visible:outline-info shrink-0 rounded-sm focus-visible:outline-2"
          >
            Maintain
          </Link>
        ) : null}
      </div>
    </header>
  )
}

/**
 * A compact menu button labelled with the current set ("API reference ▾").
 * A native disclosure, so it works without client JavaScript.
 */
export function DocsSetSwitcher({
  current,
  sets,
}: {
  current: { key: string; label: string }
  sets: readonly DocsTab[]
}) {
  if (sets.length <= 1)
    return (
      <span aria-current="page" className="text-fg truncate">
        {current.label}
      </span>
    )
  return (
    <details className="group relative min-w-0">
      <summary
        aria-label={`Doc set: ${current.label}`}
        className="text-fg hover:bg-fg/[0.05] focus-visible:outline-info flex cursor-pointer list-none items-center gap-1 rounded-md px-1.5 py-0.5 focus-visible:outline-2 [&::-webkit-details-marker]:hidden"
      >
        <span className="truncate">{current.label}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
        >
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>
      <ul
        aria-label="Doc sets"
        className="border-line bg-surface absolute left-0 z-30 mt-1 flex min-w-48 flex-col rounded-lg border p-1 shadow-lg"
      >
        {sets.map((set) => (
          <li key={set.key}>
            <Link
              href={set.href}
              aria-current={set.key === current.key ? 'page' : undefined}
              className="text-small text-fg-muted hover:bg-fg/[0.05] hover:text-fg aria-[current=page]:text-fg focus-visible:outline-info block rounded-md px-2 py-1.5 focus-visible:outline-2 aria-[current=page]:font-medium"
            >
              {set.label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
