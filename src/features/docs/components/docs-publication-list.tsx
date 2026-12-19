import Link from 'next/link'

import { formatDate } from '@/features/projects/format-date'

import type { DocsPublicationCard } from '../docs-publications.js'

const VISIBILITY_LABEL: Record<string, string> = {
  internal: 'Internal',
  customer: 'Customers',
}

/**
 * The Docs landing (D02): one card per publication in position order, with
 * its kind, page count, last update and who can read it, then the
 * publications the policy requires that have no pages yet. Readers get no
 * create action on a missing card.
 */
export function DocsPublicationList({
  cards,
}: {
  cards: readonly DocsPublicationCard[]
}) {
  if (cards.length === 0)
    return (
      <p className="text-fg-muted text-small">
        No documentation is published for this project yet.
      </p>
    )
  return (
    <ul
      aria-label="Publications"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {cards.map((card) =>
        card.state === 'written' ? (
          <li
            key={card.key}
            data-publication-state="written"
            className="border-line rounded-lg border p-4"
          >
            <Link
              href={card.href}
              className="text-fg text-body focus-visible:outline-info block font-medium hover:underline focus-visible:outline-2"
            >
              {card.title}
            </Link>
            <p className="text-fg-muted text-small mt-0.5">{card.kindLabel}</p>
            <dl className="text-fg-muted text-small mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt>Pages</dt>
              <dd className="text-fg">{card.pageCount}</dd>
              <dt>Updated</dt>
              <dd className="text-fg">{formatDate(card.updatedAt)}</dd>
              <dt>Visibility</dt>
              <dd className="text-fg">
                {VISIBILITY_LABEL[card.visibility] ?? card.visibility}
              </dd>
            </dl>
          </li>
        ) : (
          <li
            key={card.key}
            data-publication-state="missing"
            className="border-line rounded-lg border border-dashed p-4"
          >
            <p className="text-fg text-body font-medium">{card.title}</p>
            <p className="text-fg-muted text-small mt-0.5">{card.kindLabel}</p>
            <p className="text-fg text-small mt-3 font-medium">
              Not written yet
            </p>
            <p className="text-fg-muted text-small mt-0.5">{card.reason}</p>
          </li>
        )
      )}
    </ul>
  )
}
