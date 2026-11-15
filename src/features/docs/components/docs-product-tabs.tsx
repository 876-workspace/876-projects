import Link from 'next/link'

import type { DocsTab } from '../docs-catalog.js'

/**
 * The tab bar of a product (or of the Project's own sets): one link per doc
 * set, the active one marked `aria-current="page"`. Scrolls sideways on
 * narrow screens instead of wrapping.
 */
export function DocsProductTabs({
  tabs,
  activeKey,
  label = 'Doc sets',
}: {
  tabs: readonly DocsTab[]
  activeKey: string | null
  label?: string
}) {
  if (tabs.length === 0) return null
  return (
    <nav aria-label={label} className="border-line min-w-0 border-b">
      <ul className="-mb-px flex min-w-0 gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = tab.key === activeKey
          return (
            <li key={tab.key} className="shrink-0">
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={`focus-visible:outline-info text-small block border-b-2 px-3 py-2 whitespace-nowrap focus-visible:outline-2 ${
                  active
                    ? 'border-info text-fg font-semibold'
                    : 'text-fg-muted hover:text-fg border-transparent'
                }`}
              >
                {tab.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
