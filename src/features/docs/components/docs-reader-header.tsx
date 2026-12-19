import Link from 'next/link'

import { docsProductHref, type DocsTab } from '../docs-catalog.js'
import { DocsLayerToggle } from './docs-layer-toggle.js'
import { DocsSetSwitcher } from './docs-set-switcher.js'
import { DocsSearchForm } from './docs-shell.js'

export { DocsSetSwitcher } from './docs-set-switcher.js'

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
  /** The publication or view being read; null on the project's own page. */
  current: { key: string; label: string; layerKey?: string } | null
  /** The doc sets to switch between; one or none shows a plain label. */
  sets: readonly DocsTab[]
  /** Viewers with `docs.maintain` (D04); the same check as the Maintain toggle. */
  canMaintain: boolean
  query?: string
}) {
  return (
    <header
      data-docs-reader-header=""
      className="border-line flex min-w-0 flex-col gap-y-2 border-b pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4"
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
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:w-auto sm:flex-none sm:justify-end">
        <DocsLayerToggle className="order-1 sm:order-none" />
        <DocsSearchForm
          base={base}
          query={query}
          className="order-3 basis-full sm:order-none sm:w-auto sm:basis-auto"
        />
        {canMaintain ? (
          <Link
            href={`${base}/maintain`}
            className="text-fg-muted text-small hover:text-fg focus-visible:outline-info order-2 shrink-0 rounded-sm focus-visible:outline-2 sm:order-none"
          >
            Maintain
          </Link>
        ) : null}
      </div>
    </header>
  )
}
