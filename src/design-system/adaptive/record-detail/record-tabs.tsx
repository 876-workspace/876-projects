'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import { RouteTabs, type RouteTabItem } from '@/design-system/data/route-tabs'

/**
 * The record's route tabs. On compact they stick under the top bar
 * (`--console-topbar-bottom`) on the page background, and draw a hairline
 * once stuck (`data-stuck`). Elsewhere they are the plain tab strip.
 */
export function RecordTabs({
  tabs,
  className,
}: {
  tabs: RouteTabItem[]
  className?: string
}) {
  return (
    <RecordTabsFrame className={className}>
      <RouteTabs tabs={tabs} />
    </RecordTabsFrame>
  )
}

/**
 * The sticky frame the record's tabs sit in, shared by the route tabs and
 * the phone tab bar (`RecordTabBar`).
 */
export function RecordTabsFrame({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const sentinel = React.useRef<HTMLSpanElement>(null)
  const [stuck, setStuck] = React.useState(false)

  React.useEffect(() => {
    const node = sentinel.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const offset = parseFloat(
      getComputedStyle(node).getPropertyValue('--console-topbar-bottom')
    )
    const top = Number.isFinite(offset) ? Math.round(offset) : 0
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return
        setStuck(
          !entry.isIntersecting && entry.boundingClientRect.top <= top + 1
        )
      },
      { root: null, rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <span
        ref={sentinel}
        aria-hidden="true"
        data-slot="record-tabs-sentinel"
        className="ds-record-tabs-sentinel"
      />
      <div
        data-slot="record-tabs"
        data-stuck={stuck ? 'true' : 'false'}
        className={cn('ds-record-tabs', className)}
      >
        {children}
      </div>
    </>
  )
}
