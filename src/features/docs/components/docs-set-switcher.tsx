'use client'

import Link from 'next/link'
import { Fragment } from 'react'

import type { DocsTab } from '../docs-catalog.js'
import { groupSetsByLayer, withLayerModeHref } from '../docs-layers.js'
import { useDocsLayerMode } from './docs-layer-context.js'

/**
 * Compact set switcher labelled with the current set ("API reference ▾"),
 * grouped by the four D04 layers (Guides, Reference, Internals, Operations).
 * Hides `Internals` in "Using it" mode unless it is the active set, and
 * reveals it in "How it's built" mode (spec §1, §5.4).
 */
export function DocsSetSwitcher({
  current,
  sets,
}: {
  /** `layerKey`: the doc set kind of the current publication. */
  current: { key: string; label: string; layerKey?: string }
  sets: readonly DocsTab[]
}) {
  const mode = useDocsLayerMode()
  const groups = groupSetsByLayer(sets, {
    mode,
    activeSetKey: current.layerKey ?? current.key,
  })
  const visibleCount = groups.reduce((sum, group) => sum + group.items.length, 0)

  if (visibleCount <= 1)
    return (
      <span aria-current="page" className="text-fg truncate">
        {current.label}
      </span>
    )

  return (
    <details className="group relative min-w-0">
      <summary
        aria-label={`Publication: ${current.label}`}
        className="text-fg hover:bg-fg/[0.05] focus-visible:outline-info flex cursor-pointer list-none items-center gap-1 rounded-md px-1.5 py-0.5 focus-visible:outline-2 [&::-webkit-details-marker]:hidden"
      >
        <span className="truncate">{current.label}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
        >
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>
      <ul
        aria-label="Publications"
        className="border-line bg-raised absolute left-0 z-30 mt-1 flex min-w-52 flex-col rounded-lg border p-1.5 shadow-lg"
      >
        {groups.map((group, groupIndex) => (
          <Fragment key={group.key}>
            <li
              role="presentation"
              data-docs-layer-heading={group.key}
              className={`text-fg-muted text-caption px-2 pt-1 pb-0.5 font-medium tracking-wide uppercase ${
                groupIndex > 0 ? 'border-line mt-1 border-t pt-2' : ''
              }`}
            >
              {group.label}
            </li>
            {group.items.map((set) => (
              <li key={set.key} data-docs-layer={group.key}>
                <Link
                  href={withLayerModeHref(set.href, mode)}
                  aria-current={set.key === current.key ? 'page' : undefined}
                  className="text-small text-fg-muted hover:bg-fg/[0.05] hover:text-fg aria-[current=page]:text-fg focus-visible:outline-info block rounded-md px-2 py-1.5 focus-visible:outline-2 aria-[current=page]:font-medium"
                >
                  {set.label}
                </Link>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
    </details>
  )
}
