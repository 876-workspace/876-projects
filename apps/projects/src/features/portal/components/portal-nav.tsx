'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const SECTIONS = [
  { key: 'overview', label: 'Overview', suffix: '' },
  { key: 'milestones', label: 'Milestones', suffix: '/milestones' },
  { key: 'work', label: 'Work', suffix: '/work' },
  { key: 'files', label: 'Files', suffix: '/files' },
  { key: 'discussions', label: 'Discussions', suffix: '/discussions' },
  { key: 'time', label: 'Time', suffix: '/time' },
  { key: 'invoices', label: 'Invoices', suffix: '/invoices' },
] as const

/**
 * Portal section navigation. Plain links only: portal pages are
 * server-rendered through the portal client, with no app shell.
 */
export function PortalNav({ projectId }: { projectId: string }) {
  const pathname = usePathname()
  const base = `/portal/${encodeURIComponent(projectId)}`
  return (
    <nav
      aria-label="Client portal"
      className="projects-no-scrollbar border-line -mb-px flex gap-1 overflow-x-auto overscroll-x-contain border-b"
    >
      {SECTIONS.map((section) => {
        const href = `${base}${section.suffix}`
        const active =
          section.suffix === ''
            ? pathname === base
            : pathname === href || pathname.startsWith(`${href}/`)
        return (
          <Link
            key={section.key}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'focus-visible:outline-info border-fg text-fg -mb-px inline-flex shrink-0 items-center border-b-2 px-3 py-2.5 text-[12.5px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1'
                : 'text-fg-muted hover:text-fg focus-visible:outline-info -mb-px inline-flex shrink-0 items-center border-b-2 border-transparent px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1'
            }
          >
            {section.label}
          </Link>
        )
      })}
    </nav>
  )
}
