import Link from 'next/link'
import type { DocsSetMenu } from '@876/projects/contracts'

import {
  docsMenuItemHref,
  selectedMenuItem,
  type DocsMenuItem,
} from '../docs-catalog.js'
import { DocsMenuActiveScroll } from './docs-menu-active-scroll.js'

const rowClass =
  'text-small block rounded-md px-2 py-1.5 [overflow-wrap:anywhere] focus-visible:outline-info focus-visible:outline-2'

/** What the menu shows: the computed label (D06), or the title from older APIs. */
export function docsMenuLabel(item: DocsMenuItem): string {
  return item.label ?? item.title
}

/**
 * The left menu of one doc set, the way Stripe's reads (D06): category
 * headings over their resources, Title Case group titles, then items by their
 * reader label. No HTTP method badge: the method sits on the page. Labels wrap
 * to at most two lines with the full text in a tooltip, and the menu never
 * scrolls sideways. An item with an `anchor` links to `pageKey#anchor`. The
 * selected page (and anchor) is marked `aria-current="page"` and scrolled into
 * view.
 */
export function DocsSetMenuNav({
  menu,
  base,
  activePageId,
  activeAnchor,
}: {
  menu: DocsSetMenu
  base: string
  activePageId?: string
  activeAnchor?: string
}) {
  const selected = selectedMenuItem(menu, activePageId, activeAnchor)
  const isSelected = (item: DocsMenuItem) => item === selected
  const navId = `docs-menu-${menu.set.key}`
  return (
    <nav
      id={navId}
      aria-label={`${menu.set.label} pages`}
      className="min-w-0 overflow-x-hidden"
    >
      {menu.groups.length === 0 ? (
        <p className="text-fg-muted text-small px-2 py-1">No pages yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {menu.groups.map((group, index) => {
            const category = group.category ?? null
            const showCategory =
              category !== null &&
              category !== (menu.groups[index - 1]?.category ?? null)
            return (
              <div key={group.key}>
                {showCategory ? (
                  <p className="text-fg text-small mb-2 px-2 font-medium">
                    {category}
                  </p>
                ) : null}
                <p className="text-fg-muted text-caption px-2 font-normal">
                  {group.title}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {group.items.map((item) => {
                    const active = isSelected(item)
                    const label = docsMenuLabel(item)
                    return (
                      <li
                        key={`${item.pageId}:${item.anchor ?? ''}`}
                        data-depth={item.depth}
                      >
                        <Link
                          href={docsMenuItemHref(base, item)}
                          aria-current={active ? 'page' : undefined}
                          title={label}
                          style={
                            item.depth > 0
                              ? {
                                  paddingLeft: `${0.5 + item.depth * 0.75}rem`,
                                }
                              : undefined
                          }
                          className={`${rowClass} ${
                            active
                              ? 'bg-fg/[0.08] text-fg font-medium'
                              : 'text-fg-muted hover:bg-fg/[0.05] hover:text-fg'
                          }`}
                        >
                          <span className="line-clamp-2 min-w-0">{label}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      )}
      {selected ? <DocsMenuActiveScroll navId={navId} /> : null}
    </nav>
  )
}
