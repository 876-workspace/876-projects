import Link from 'next/link'
import type { DocsSetMenu } from '@876/projects/contracts'

import {
  docsMenuItemHref,
  selectedMenuItem,
  type DocsMenuItem,
} from '../docs-catalog.js'

const rowClass =
  'text-small flex items-center gap-2 rounded-md px-2 py-1.5 focus-visible:outline-info focus-visible:outline-2'

/**
 * The left menu of one doc set: group titles, then items. An item with an
 * `anchor` links to `pageKey#anchor`; an API reference item shows its HTTP
 * method as a small badge before the title. The selected page (and anchor) is
 * marked `aria-current="page"`.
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
  return (
    <nav aria-label={`${menu.set.label} pages`} className="min-w-0">
      {menu.groups.length === 0 ? (
        <p className="text-fg-muted text-small px-2 py-1">No pages yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {menu.groups.map((group) => (
            <div key={group.key}>
              <p className="text-fg-muted text-caption px-2 font-medium tracking-wide uppercase">
                {group.title}
              </p>
              <ul className="mt-1 flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const active = isSelected(item)
                  return (
                    <li
                      key={`${item.pageId}:${item.anchor ?? ''}`}
                      data-depth={item.depth}
                    >
                      <Link
                        href={docsMenuItemHref(base, item)}
                        aria-current={active ? 'page' : undefined}
                        style={
                          item.depth > 0
                            ? { paddingLeft: `${0.5 + item.depth * 0.75}rem` }
                            : undefined
                        }
                        className={`${rowClass} ${
                          active
                            ? 'bg-fg/[0.08] text-fg font-medium'
                            : 'text-fg-muted hover:bg-fg/[0.05] hover:text-fg'
                        }`}
                      >
                        {item.method ? (
                          <span className="border-line bg-surface-2 text-fg-muted text-tiny shrink-0 rounded border px-1 font-mono uppercase">
                            {item.method}
                          </span>
                        ) : null}
                        <span className="min-w-0">{item.title}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </nav>
  )
}
