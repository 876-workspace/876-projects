'use client'

import Link from 'next/link'
import type { DocsCatalog } from '@876/projects/contracts'

import {
  catalogHasPages,
  docsProductHref,
  docsProductSetHref,
  docsProjectSetHref,
  productHasPages,
} from '../docs-catalog.js'
import {
  isSetVisibleInLayerMode,
  layerForDocSet,
  withLayerModeHref,
  type DocsLayerMode,
} from '../docs-layers.js'
import { docsPageHref } from '../docs-tree.js'
import { useDocsLayerMode } from './docs-layer-context.js'

const cardClass =
  'border-line hover:bg-fg/[0.03] focus-visible:outline-info block rounded-lg border p-4 focus-visible:outline-2'

type Card = {
  key: string
  title: string
  subtitle: string | null
  href: string
}

/** The Project's own cards: Overview, Get started, Guides and any other non-reference set. */
function startHereCards(
  catalog: DocsCatalog,
  base: string,
  mode: DocsLayerMode
): Card[] {
  const cards: Card[] = []
  if (catalog.projectOverviewPageKey !== null)
    cards.push({
      key: 'overview',
      title: 'Overview',
      subtitle: null,
      href: withLayerModeHref(
        docsPageHref(base, catalog.projectOverviewPageKey),
        mode
      ),
    })
  for (const set of catalog.projectSets) {
    if (set.reference) continue
    if (layerForDocSet(set.key) === 'internals') continue
    if (set.key === 'overview' && catalog.projectOverviewPageKey !== null)
      continue
    cards.push({
      key: set.key,
      title: set.label,
      subtitle: null,
      href: withLayerModeHref(docsProjectSetHref(base, set.key), mode),
    })
  }
  return cards
}

/**
 * One card per reference set, across the Project's products (D03). The block
 * already names the Project, so its own sets show only the set; a product's
 * set names the product once, under the set.
 */
function referenceCards(
  catalog: DocsCatalog,
  base: string,
  mode: DocsLayerMode
): Card[] {
  return [
    ...catalog.projectSets
      .filter((set) => set.reference)
      .map((set) => ({
        key: `project:${set.key}`,
        title: set.label,
        subtitle: null,
        href: withLayerModeHref(docsProjectSetHref(base, set.key), mode),
      })),
    ...catalog.products.flatMap((product) =>
      product.sets
        .filter((set) => set.reference)
        .map((set) => ({
          key: `${product.key}:${set.key}`,
          title: set.label,
          subtitle: product.name,
          href: withLayerModeHref(
            docsProductSetHref(base, product.key, set.key),
            mode
          ),
        }))
    ),
  ]
}

/** Internals cards shown when "How it's built" mode is active (spec §1, §5.4). */
function internalsCards(
  catalog: DocsCatalog,
  base: string,
  mode: DocsLayerMode
): Card[] {
  if (mode !== 'built') return []
  return [
    ...catalog.projectSets
      .filter((set) => layerForDocSet(set.key) === 'internals')
      .map((set) => ({
        key: `project:${set.key}`,
        title: set.label,
        subtitle: null,
        href: withLayerModeHref(docsProjectSetHref(base, set.key), mode),
      })),
    ...catalog.products.flatMap((product) =>
      product.sets
        .filter((set) => layerForDocSet(set.key) === 'internals')
        .map((set) => ({
          key: `${product.key}:${set.key}`,
          title: set.label,
          subtitle: product.name,
          href: withLayerModeHref(
            docsProductSetHref(base, product.key, set.key),
            mode
          ),
        }))
    ),
  ]
}

function CardGrid({ cards }: { cards: readonly Card[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <li key={card.key}>
          <Link href={card.href} className={cardClass}>
            <span className="text-fg text-body block font-medium">
              {card.title}
            </span>
            {card.subtitle ? (
              <span className="text-fg-muted text-small mt-0.5 block">
                {card.subtitle}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  )
}

export type DocsEmptyProjectMaintainerDetail = {
  summary: string
  maintainHref: string
  createHref: string
}

/**
 * One Project's block of the Docs catalog (D27): its name, a Start here row, a
 * card per product and a Reference row. Never the Project's work-tracking
 * description (D03), and no page counts. For a Project with no visible pages,
 * shows its name, "No pages yet", and — for maintainers only — what is missing,
 * without inventing pages or empty categories.
 *
 * `base` is the Project's docs base (`/projects/{id}/docs`).
 */
export function DocsProjectBlock({
  catalog,
  base,
  headingHref,
  emptyMaintainerDetail,
}: {
  catalog: DocsCatalog
  base: string
  /** Makes the Project name a link (the hub links it to the Project's Docs). */
  headingHref?: string
  /** Maintainer-only missing details shown when the Project has no pages yet. */
  emptyMaintainerDetail?: DocsEmptyProjectMaintainerDetail | null
}) {
  const mode = useDocsLayerMode()
  const headingId = `docs-project-${catalog.project.id}`
  if (!catalogHasPages(catalog)) {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-2">
        <header>
          <h2
            id={headingId}
            className="text-fg text-heading font-semibold tracking-tight"
          >
            {headingHref ? (
              <Link
                href={withLayerModeHref(headingHref, mode)}
                className="hover:underline"
              >
                {catalog.project.name}
              </Link>
            ) : (
              catalog.project.name
            )}
          </h2>
        </header>
        <div className="border-line rounded-lg border border-dashed px-4 py-3">
          <p className="text-fg-muted text-small">No pages yet</p>
          {emptyMaintainerDetail ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-fg-muted text-small">
                {emptyMaintainerDetail.summary}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  href={emptyMaintainerDetail.maintainHref}
                  className="text-fg text-small focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2"
                >
                  Maintain
                </Link>
                <Link
                  href={emptyMaintainerDetail.createHref}
                  className="text-fg text-small focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2"
                >
                  Create page
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    )
  }
  const start = startHereCards(catalog, base, mode)
  const products = catalog.products.filter(productHasPages)
  const reference = referenceCards(catalog, base, mode)
  const internals = internalsCards(catalog, base, mode)
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-5">
      <header>
        <h2
          id={headingId}
          className="text-fg text-heading font-semibold tracking-tight"
        >
          {headingHref ? (
            <Link
              href={withLayerModeHref(headingHref, mode)}
              className="hover:underline"
            >
              {catalog.project.name}
            </Link>
          ) : (
            catalog.project.name
          )}
        </h2>
      </header>
      {start.length > 0 ? (
        <div>
          <h3 className="text-fg-muted text-caption mb-2 font-medium tracking-wide uppercase">
            Start here
          </h3>
          <CardGrid cards={start} />
        </div>
      ) : null}
      {products.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const visibleSets = product.sets.filter((set) =>
              isSetVisibleInLayerMode(set.key, mode)
            )
            return (
              <li
                key={product.entityId}
                className="border-line rounded-lg border p-4"
              >
                <Link
                  href={withLayerModeHref(
                    docsProductHref(base, product.key),
                    mode
                  )}
                  className="text-fg text-body focus-visible:outline-info block font-medium hover:underline focus-visible:outline-2"
                >
                  {product.name}
                </Link>
                {product.summary ? (
                  <p className="text-fg-muted text-small mt-0.5 line-clamp-2">
                    {product.summary}
                  </p>
                ) : null}
                <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
                  {visibleSets.map((set) => (
                    <li key={set.key}>
                      <Link
                        href={withLayerModeHref(
                          set.key === 'overview'
                            ? docsProductHref(base, product.key)
                            : docsProductSetHref(base, product.key, set.key),
                          mode
                        )}
                        className="text-small focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2"
                      >
                        {set.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
      ) : null}
      {reference.length > 0 ? (
        <div>
          <h3 className="text-fg-muted text-caption mb-2 font-medium tracking-wide uppercase">
            Reference
          </h3>
          <CardGrid cards={reference} />
        </div>
      ) : null}
      {internals.length > 0 ? (
        <div data-docs-layer="internals">
          <h3 className="text-fg-muted text-caption mb-2 font-medium tracking-wide uppercase">
            Internals
          </h3>
          <CardGrid cards={internals} />
        </div>
      ) : null}
    </section>
  )
}
