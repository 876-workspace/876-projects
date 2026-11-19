'use client'

import Link from 'next/link'
import type { MouseEvent } from 'react'
import type { DocsSetMenu } from '@876/projects/contracts'

import {
  docsMenuItemHref,
  flattenSetMenu,
  selectedMenuItem,
  type DocsMenuItem,
} from '../docs-catalog.js'
import { DocsMenuActiveScroll } from './docs-menu-active-scroll.js'
import { useDocsScroll } from './docs-scroll-context.js'

const rowClass =
  'text-small block rounded-md px-2 py-1.5 [overflow-wrap:anywhere] focus-visible:outline-info focus-visible:outline-2'

/** What the menu shows: the computed label (D06), or the title from older APIs. */
export function docsMenuLabel(item: DocsMenuItem): string {
  return item.label ?? item.title
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}

function stripHash(href: string): string {
  const at = href.indexOf('#')
  return at === -1 ? href : href.slice(0, at)
}

/**
 * The left menu of one doc set, the way Stripe's reads (D06): category
 * headings over their resources, Title Case group titles, then items by their
 * reader label. No HTTP method badge: the method sits on the page. Labels wrap
 * to at most two lines with the full text in a tooltip, and the menu never
 * scrolls sideways. An item with an `anchor` links to `pageKey#anchor`. The
 * selected page (and anchor) is marked `aria-current="page"` and scrolled into
 * view. In continuous reference mode (spec §5.1, §5.4), the active item follows
 * scroll-spy and clicking an item already in the DOM window jumps smoothly
 * with `pushState`.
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
  const { continuous, activeSection, jumpTo } = useDocsScroll()
  const serverSelected = selectedMenuItem(menu, activePageId, activeAnchor)
  let selected = serverSelected
  if (continuous && activeSection?.canonicalHref) {
    const all = flattenSetMenu(menu)
    const exact = all.find(
      (item) => docsMenuItemHref(base, item) === activeSection.canonicalHref
    )
    const pathOnly = stripHash(activeSection.canonicalHref)
    const byPath =
      exact ??
      all.find((item) => docsMenuItemHref(base, item) === pathOnly) ??
      all.find((item) => stripHash(docsMenuItemHref(base, item)) === pathOnly)
    if (byPath) selected = byPath
  }
  const isSelected = (item: DocsMenuItem) => item === selected
  const activeKey = selected
    ? `${selected.pageId}:${selected.anchor ?? ''}`
    : null
  return (
    <nav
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
                    const href = docsMenuItemHref(base, item)
                    return (
                      <li
                        key={`${item.pageId}:${item.anchor ?? ''}`}
                        data-depth={item.depth}
                      >
                        <Link
                          href={href}
                          aria-current={active ? 'page' : undefined}
                          title={label}
                          onClick={(event) => {
                            if (!isPlainLeftClick(event)) return
                            if (continuous) {
                              if (jumpTo({ href }, 'push')) {
                                event.preventDefault()
                                event.currentTarget
                                  .closest('details')
                                  ?.removeAttribute('open')
                              }
                            } else if (
                              item.anchor &&
                              item.pageId === activePageId
                            ) {
                              if (jumpTo({ id: item.anchor }, 'push')) {
                                event.preventDefault()
                                event.currentTarget
                                  .closest('details')
                                  ?.removeAttribute('open')
                              }
                            }
                          }}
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
      {selected ? <DocsMenuActiveScroll activeKey={activeKey} /> : null}
    </nav>
  )
}
