'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { EllipsisHorizontalIcon } from '@/components/ui/icons'

import { ProjectsTabStrip } from '@/design-system/layout/projects-tab-strip'
import { isProjectsTabActive } from '@/design-system/layout/projects-tab-strip'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTitle,
  ProjectsSheetTrigger,
} from '@/design-system/overlays/projects-sheet'

export function IssueTabs({
  issueRef,
  commentCount,
  canViewDelivery,
}: {
  issueRef: string
  commentCount: number
  canViewDelivery: boolean
}) {
  const pathname = usePathname()
  const base = `/issues/${encodeURIComponent(issueRef)}`
  const tabs = [
    { label: 'Overview', href: base, exact: true },
    ...(canViewDelivery
      ? [{ label: 'Delivery', href: `${base}/delivery` }]
      : []),
    {
      label: (
        <span className="inline-flex items-center gap-1.5">
          Comments
          {commentCount > 0 ? (
            <span className="bg-surface-2 text-fg-muted rounded-full px-1.5 py-0.5 text-[10.5px] tabular-nums">
              {commentCount}
            </span>
          ) : null}
        </span>
      ),
      href: `${base}/discussion`,
    },
    { label: 'Activity', href: `${base}/activity` },
    { label: 'Files', href: `${base}/files` },
  ]
  const primaryTabs = tabs.slice(0, canViewDelivery ? 3 : 2)
  const moreTabs = tabs.slice(canViewDelivery ? 3 : 2)
  const moreActive = moreTabs.some((tab) => isProjectsTabActive(tab, pathname))

  return (
    <>
      <div className="mt-3 hidden sm:block">
        <ProjectsTabStrip tabs={tabs} />
      </div>
      <nav
        aria-label="Issue sections"
        className="border-line mt-3 grid min-w-0 grid-cols-4 border-b sm:hidden"
      >
        {primaryTabs.map((tab) => {
          const active = isProjectsTabActive(tab, pathname)
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 min-w-0 items-center justify-center border-b-2 px-1 text-center text-xs font-medium ${
                active
                  ? 'border-fg text-fg'
                  : 'text-fg-muted border-transparent'
              }`}
            >
              <span className="max-w-full truncate">{tab.label}</span>
            </Link>
          )
        })}
        <ProjectsSheet>
          <ProjectsSheetTrigger
            aria-current={moreActive ? 'page' : undefined}
            className={`flex min-h-12 min-w-0 cursor-pointer items-center justify-center gap-1 border-b-2 px-1 text-xs font-medium ${
              moreActive
                ? 'border-fg text-fg'
                : 'text-fg-muted border-transparent'
            }`}
          >
            <EllipsisHorizontalIcon aria-hidden="true" className="size-4" />
            More
          </ProjectsSheetTrigger>
          <ProjectsSheetContent
            side="bottom"
            className="max-h-[70svh] gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)]"
          >
            <div className="border-line border-b px-4 py-3">
              <ProjectsSheetTitle>Issue sections</ProjectsSheetTitle>
              <p className="sr-only">More sections for this issue</p>
            </div>
            <nav aria-label="More issue sections" className="grid gap-1 p-3">
              {moreTabs.map((tab) => {
                const active = isProjectsTabActive(tab, pathname)
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={active ? 'page' : undefined}
                    className={`text-small flex min-h-11 items-center rounded-lg px-3 ${
                      active
                        ? 'bg-surface-2 text-fg font-medium'
                        : 'text-fg-muted'
                    }`}
                  >
                    {tab.label}
                  </Link>
                )
              })}
            </nav>
          </ProjectsSheetContent>
        </ProjectsSheet>
      </nav>
    </>
  )
}
