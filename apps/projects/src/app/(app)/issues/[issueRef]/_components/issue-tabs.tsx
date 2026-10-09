'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { EllipsisHorizontalIcon } from '@876/ui/icons'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@876/ui/sheet'
import {
  RouteTabs,
  isRouteTabActive,
  type RouteTabItem,
} from '@876/ui/route-tabs'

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
  const discussionLabel = (
    <span className="inline-flex items-center gap-1.5">
      Discussion
      {commentCount > 0 ? (
        <span className="bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 text-[0.6875rem] tabular-nums">
          {commentCount}
        </span>
      ) : null}
    </span>
  )
  const tabs: RouteTabItem[] = [
    { label: 'Overview', href: base, exact: true },
    ...(canViewDelivery
      ? [{ label: 'Delivery', href: `${base}/delivery` }]
      : []),
    { label: discussionLabel, href: `${base}/discussion` },
    { label: 'Activity', href: `${base}/activity` },
    { label: 'Files', href: `${base}/files` },
  ]
  const primaryTabs = tabs.slice(0, canViewDelivery ? 3 : 2)
  const moreTabs = tabs.slice(canViewDelivery ? 3 : 2)
  const moreActive = moreTabs.some((tab) => isRouteTabActive(tab, pathname))

  return (
    <>
      <RouteTabs
        tabs={tabs}
        className="876-detail-header-shell 876-detail-header-tabs [&_[aria-current=page]]:border-primary [&_[aria-current=page]]:text-foreground hidden min-h-11 min-w-0 border-b border-[var(--876-surface-border)] bg-[var(--876-canvas)] min-[901px]:sticky min-[901px]:top-0 min-[901px]:z-20 min-[901px]:min-h-10 sm:flex"
      />
      <nav
        aria-label="Issue sections"
        className="grid min-w-0 grid-cols-4 border-b border-[var(--876-surface-border)] bg-[var(--876-canvas)] sm:hidden"
      >
        {primaryTabs.map((tab) => {
          const active = isRouteTabActive(tab, pathname)
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 min-w-0 items-center justify-center border-b-2 px-1 text-center text-xs font-medium ${active ? 'border-primary text-foreground' : 'text-muted-foreground border-transparent'}`}
            >
              <span className="max-w-full truncate">{tab.label}</span>
            </Link>
          )
        })}
        <Sheet>
          <SheetTrigger
            aria-current={moreActive ? 'page' : undefined}
            className={`flex min-h-12 min-w-0 items-center justify-center gap-1 border-b-2 px-1 text-xs font-medium ${moreActive ? 'border-primary text-foreground' : 'text-muted-foreground border-transparent'}`}
          >
            <EllipsisHorizontalIcon aria-hidden="true" className="size-4" />
            More
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[70svh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
          >
            <SheetHeader className="border-b px-4 py-3">
              <SheetTitle>Issue sections</SheetTitle>
              <SheetDescription className="sr-only">
                More sections for this issue
              </SheetDescription>
            </SheetHeader>
            <nav aria-label="More issue sections" className="grid gap-1 p-3">
              {moreTabs.map((tab) => {
                const active = isRouteTabActive(tab, pathname)
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-11 items-center rounded-lg px-3 text-sm ${active ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground'}`}
                  >
                    {tab.label}
                  </Link>
                )
              })}
            </nav>
          </SheetContent>
        </Sheet>
      </nav>
    </>
  )
}
