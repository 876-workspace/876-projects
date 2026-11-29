'use client'

import Link from 'next/link'

import type { DocsTab } from '../docs-catalog.js'
import { groupSetsByLayer, withLayerModeHref } from '../docs-layers.js'
import { useDocsLayerMode } from './docs-layer-context.js'

const linkClass =
  'text-small block rounded-md px-2 py-1 [overflow-wrap:anywhere] focus-visible:outline-info focus-visible:outline-2'

/**
 * Left-sidebar navigation grouped by the four D04 layers (spec §1):
 * Guides, Reference, Internals (revealed in "How it's built" mode), and
 * Operations. Links preserve `?view=built` when in "How it's built" mode.
 */
export function DocsLayerNav({
  sets,
  currentSetKey,
  className = '',
}: {
  sets: readonly DocsTab[]
  currentSetKey?: string | null
  className?: string
}) {
  const mode = useDocsLayerMode()
  const groups = groupSetsByLayer(sets, {
    mode,
    activeSetKey: currentSetKey ?? null,
  })
  if (groups.length === 0) return null

  return (
    <nav
      aria-label="Documentation layers"
      data-docs-layer-nav=""
      className={`border-line mb-4 min-w-0 overflow-x-hidden border-b pb-4 ${className}`.trim()}
    >
      <div className="flex flex-col gap-3">
        {groups.map((group) => (
          <div key={group.key} data-docs-layer={group.key}>
            <p
              data-docs-layer-heading={group.key}
              className="text-fg-muted text-caption mb-1 px-2 font-medium tracking-wide uppercase"
            >
              {group.label}
            </p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((set) => {
                const active = set.key === currentSetKey
                return (
                  <li key={set.key}>
                    <Link
                      href={withLayerModeHref(set.href, mode)}
                      aria-current={active ? 'page' : undefined}
                      className={`${linkClass} ${
                        active
                          ? 'bg-fg/[0.08] text-fg font-medium'
                          : 'text-fg-muted hover:bg-fg/[0.05] hover:text-fg'
                      }`}
                    >
                      {set.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
