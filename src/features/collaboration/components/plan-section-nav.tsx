import type { RichDoc } from '@876/projects/richdoc'

import { richDocOutline } from '@/features/richdoc/outline'

/** Plans shorter than this read top to bottom without navigation. */
const MIN_SECTIONS = 4

function SectionLinks({ doc }: { doc: RichDoc }) {
  const items = richDocOutline(doc, 2)
  return (
    <ol className="flex flex-col gap-1.5">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            className="text-fg-muted hover:text-fg block truncate"
          >
            {item.title}
          </a>
        </li>
      ))}
    </ol>
  )
}

/**
 * Section list for long plans. Static anchors, no client JavaScript: a
 * collapsible list above the plan on small screens, and a column list beside
 * it on large ones. Returns null for short plans.
 */
export function PlanSectionNav({
  doc,
  placement,
}: {
  doc: RichDoc
  placement: 'inline' | 'aside'
}) {
  if (richDocOutline(doc, 2).length < MIN_SECTIONS) return null
  if (placement === 'inline') {
    return (
      <details className="text-small border-line mb-6 border-y py-3 lg:hidden print:hidden">
        <summary className="text-fg cursor-pointer font-medium">
          Sections
        </summary>
        <nav aria-label="Sections" className="mt-3">
          <SectionLinks doc={doc} />
        </nav>
      </details>
    )
  }
  return (
    <nav aria-label="Sections" className="hidden lg:block print:hidden">
      <h2 className="text-fg mb-2 font-medium">Sections</h2>
      <SectionLinks doc={doc} />
    </nav>
  )
}
