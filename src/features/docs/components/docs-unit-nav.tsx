import Link from 'next/link'
import type { ReactNode } from 'react'

import { docsPageHref } from '../docs-tree.js'
import { groupContainsPage, type DocsNavGroup } from '../docs-units.js'

/** Entity-grouped navigation for unit pages: entity tree, then kind sections. */
export function DocsUnitNav({
  groups,
  base,
  activeId,
}: {
  groups: DocsNavGroup[]
  base: string
  activeId?: string
}) {
  const renderGroup = (group: DocsNavGroup): ReactNode => (
    <li key={group.id}>
      <details
        open={activeId ? groupContainsPage(group, activeId) : false}
        className="group"
      >
        <summary className="text-fg text-small flex cursor-pointer list-none items-center gap-0.5 py-1 font-medium [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="text-fg-muted text-tiny inline-block w-4 shrink-0 text-center transition-transform group-open:rotate-90"
          >
            ▸
          </span>
          {group.name}
        </summary>
        <div className="border-fg/10 mt-0.5 ml-2 border-l pl-2">
          {group.sections.map((section) => (
            <div key={section.label} className="mt-1">
              <p className="text-fg-muted text-caption px-2 font-medium tracking-wide uppercase">
                {section.label}
              </p>
              <ul className="flex flex-col gap-0.5">
                {section.pages.map((page) => {
                  const active = page.id === activeId
                  const muted = page.unit.status === 'stub'
                  return (
                    <li key={page.id}>
                      <Link
                        href={docsPageHref(base, page.key)}
                        aria-current={active ? 'page' : undefined}
                        data-status={page.unit.status ?? undefined}
                        className={
                          active
                            ? 'bg-fg/[0.08] text-fg text-small block rounded-md px-2 py-1.5 font-medium'
                            : `hover:bg-fg/[0.05] hover:text-fg text-small block rounded-md px-2 py-1.5 ${muted ? 'text-fg-muted/60' : 'text-fg-muted'}`
                        }
                      >
                        {page.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {group.children.length > 0 ? (
            <ul className="mt-1 flex flex-col gap-0.5">
              {group.children.map(renderGroup)}
            </ul>
          ) : null}
        </div>
      </details>
    </li>
  )
  return (
    <ul className="mt-3 flex flex-col gap-0.5">{groups.map(renderGroup)}</ul>
  )
}
