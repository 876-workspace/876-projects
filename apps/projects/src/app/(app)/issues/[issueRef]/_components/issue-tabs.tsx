'use client'

import { RouteTabs, type RouteTabItem } from '@876/ui/route-tabs'

export function IssueTabs({
  issueRef,
  commentCount,
  canViewDelivery,
}: {
  issueRef: string
  commentCount: number
  canViewDelivery: boolean
}) {
  const base = `/issues/${encodeURIComponent(issueRef)}`
  const tabs: RouteTabItem[] = [
    { label: 'Overview', href: base, exact: true },
    ...(canViewDelivery
      ? [{ label: 'Delivery', href: `${base}/delivery` }]
      : []),
    {
      label: (
        <span className="inline-flex items-center gap-2">
          Discussion
          {commentCount > 0 ? (
            <span className="bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 text-[0.6875rem] tabular-nums">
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

  return (
    <RouteTabs
      tabs={tabs}
      className="876-detail-header-shell 876-detail-header-tabs [&_[aria-current=page]]:border-primary [&_[aria-current=page]]:text-foreground min-h-11 min-w-0 border-b border-[var(--876-surface-border)] bg-[var(--876-canvas)] [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] min-[901px]:sticky min-[901px]:top-0 min-[901px]:z-20 min-[901px]:min-h-10 min-[901px]:[mask-image:none]"
    />
  )
}
