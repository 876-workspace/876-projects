'use client'

import type { MouseEvent } from 'react'

import type { DocsTocEntry } from '../docs-page-view.js'
import { useDocsScroll } from './docs-scroll-context.js'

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

/**
 * The anchor list shared by the desktop "On this page" column and the narrow
 * disclosure. Highlights the active heading with `aria-current="location"`
 * (defaulting to the first heading so the server render works without JS) and
 * locks scroll-spy for 700 ms on click (spec §5.1).
 */
export function DocsTocList({
  entries,
  closeDetailsOnClick = false,
}: {
  entries: readonly DocsTocEntry[]
  closeDetailsOnClick?: boolean
}) {
  const { activeId, sections, jumpTo } = useDocsScroll()
  const ids = new Set(entries.map((entry) => entry.id))
  let currentId: string | null = null
  if (activeId && ids.has(activeId)) {
    currentId = activeId
  } else if (activeId) {
    const index = sections.findIndex((section) => section.id === activeId)
    for (let at = index - 1; at >= 0; at -= 1) {
      if (ids.has(sections[at]!.id)) {
        currentId = sections[at]!.id
        break
      }
    }
  }
  if (!currentId) currentId = entries[0]?.id ?? null

  return (
    <ul className="mt-1 flex flex-col gap-0.5">
      {entries.map((entry) => {
        const active = entry.id === currentId
        return (
          <li key={entry.id}>
            <a
              href={`#${entry.id}`}
              aria-current={active ? 'location' : undefined}
              onClick={(event) => {
                if (!isPlainLeftClick(event)) return
                if (jumpTo({ id: entry.id }, 'push')) {
                  event.preventDefault()
                  if (closeDetailsOnClick)
                    event.currentTarget
                      .closest('details')
                      ?.removeAttribute('open')
                }
              }}
              className={`focus-visible:outline-info text-small block rounded-md px-2 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                active
                  ? 'bg-fg/[0.08] text-fg font-medium'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {entry.title}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Right-hand "On this page" table of contents with scroll-spy (spec §5.1). */
export function DocsTocNav({ entries }: { entries: readonly DocsTocEntry[] }) {
  if (entries.length === 0) return null
  return (
    <nav aria-label="On this page" className="min-w-0">
      <p className="text-fg-muted text-caption px-2 font-medium tracking-wide uppercase">
        On this page
      </p>
      <DocsTocList entries={entries} />
    </nav>
  )
}
