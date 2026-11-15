import type { DocsPageDetail } from '@876/projects/contracts'

import { docsPageTocEntries } from '../docs-page-view.js'
import type { DocsUnitMeta } from '../docs-units.js'

/**
 * Narrow-viewport section selector: the `DocsToc` counterpart below the
 * xl breakpoint, where the desktop table of contents is hidden. Consumes
 * the same published page detail — titles and keys only, never section
 * bodies — inside a collapsed disclosure so long articles keep a usable
 * return path to every section without pushing content down.
 */
export function DocsMobileSections({
  detail,
  unit,
}: {
  detail: DocsPageDetail
  unit: DocsUnitMeta | null
}) {
  const entries = docsPageTocEntries(detail, unit)
  if (entries.length === 0) return null
  return (
    <details className="group mb-6 xl:hidden">
      <summary className="text-fg-muted text-small cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="mr-1 inline-block transition-transform group-open:rotate-90"
        >
          ▸
        </span>
        On this page
      </summary>
      <nav aria-label="On this page" className="mt-2 min-w-0">
        <ul className="flex flex-col gap-0.5">
          {entries.map((entry) => (
            <li key={entry.id}>
              <a
                href={`#${entry.id}`}
                className="text-fg-muted hover:text-fg text-small block rounded-md px-2 py-1"
              >
                {entry.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </details>
  )
}
