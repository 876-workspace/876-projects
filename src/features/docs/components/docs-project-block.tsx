import Link from 'next/link'
import type { DocsCatalog } from '@876/projects/contracts'

import {
  catalogHasPages,
  docsProductHref,
  docsProductSetHref,
  docsProjectSetHref,
  docsReferenceTitle,
  productHasPages,
} from '../docs-catalog.js'
import { docsPageHref } from '../docs-tree.js'

const cardClass =
  'border-line hover:bg-fg/[0.03] focus-visible:outline-info block rounded-lg border p-4 focus-visible:outline-2'

function pagesLabel(count: number): string {
  return `${count} ${count === 1 ? 'page' : 'pages'}`
}

type Card = {
  key: string
  title: string
  subtitle: string | null
  href: string
}

/** The Project's own cards: Overview, Get started, Guides and any other non-reference set. */
function startHereCards(catalog: DocsCatalog, base: string): Card[] {
  const cards: Card[] = []
  if (catalog.projectOverviewPageKey !== null)
    cards.push({
      key: 'overview',
      title: 'Overview',
      subtitle: null,
      href: docsPageHref(base, catalog.projectOverviewPageKey),
    })
  for (const set of catalog.projectSets) {
    if (set.reference) continue
    if (set.key === 'overview' && catalog.projectOverviewPageKey !== null)
      continue
    cards.push({
      key: set.key,
      title: set.label,
      subtitle: pagesLabel(set.pageCount),
      href: docsProjectSetHref(base, set.key),
    })
  }
  return cards
}

/** One card per reference set, across the Project's products. */
function referenceCards(catalog: DocsCatalog, base: string): Card[] {
  return [
    ...catalog.projectSets
      .filter((set) => set.reference)
      .map((set) => ({
        key: `project:${set.key}`,
        title: docsReferenceTitle(set.label, catalog.project.name),
        subtitle: pagesLabel(set.pageCount),
        href: docsProjectSetHref(base, set.key),
      })),
    ...catalog.products.flatMap((product) =>
      product.sets
        .filter((set) => set.reference)
        .map((set) => ({
          key: `${product.key}:${set.key}`,
          title: docsReferenceTitle(set.label, product.name),
          subtitle: pagesLabel(set.pageCount),
          href: docsProductSetHref(base, product.key, set.key),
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

/**
 * One Project's block of the Docs catalog (D27): its name and description, a
 * Start here row, a card per product and a Reference row. Renders nothing for
 * a Project with no visible pages.
 *
 * `base` is the Project's docs base (`/projects/{id}/docs`).
 */
export function DocsProjectBlock({
  catalog,
  base,
  headingHref,
}: {
  catalog: DocsCatalog
  base: string
  /** Makes the Project name a link (the hub links it to the Project's Docs). */
  headingHref?: string
}) {
  if (!catalogHasPages(catalog)) return null
  const start = startHereCards(catalog, base)
  const products = catalog.products.filter(productHasPages)
  const reference = referenceCards(catalog, base)
  const headingId = `docs-project-${catalog.project.id}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-5">
      <header>
        <h2
          id={headingId}
          className="text-fg text-heading font-semibold tracking-tight"
        >
          {headingHref ? (
            <Link href={headingHref} className="hover:underline">
              {catalog.project.name}
            </Link>
          ) : (
            catalog.project.name
          )}
        </h2>
        {catalog.project.description ? (
          <p className="text-fg-muted text-small mt-1 max-w-[68ch]">
            {catalog.project.description}
          </p>
        ) : null}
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
          {products.map((product) => (
            <li
              key={product.entityId}
              className="border-line rounded-lg border p-4"
            >
              <Link
                href={docsProductHref(base, product.key)}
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
                {product.sets.map((set) => (
                  <li key={set.key}>
                    <Link
                      href={
                        set.key === 'overview'
                          ? docsProductHref(base, product.key)
                          : docsProductSetHref(base, product.key, set.key)
                      }
                      className="text-small focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2"
                    >
                      {set.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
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
    </section>
  )
}
