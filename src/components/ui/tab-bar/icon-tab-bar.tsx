'use client'

import * as React from 'react'

import { layoutTabBarAt, type TabBarMetrics } from './geometry'
import { useTabPagerSnapshot, useTabPagerStore } from './tab-pager'

export type IconTabBarItem = {
  /** Stable key, e.g. the tab's href. */
  key: string
  /** The tab's accessible name, and its label when nothing shorter is set. */
  label: string
  /** A shorter visible label for when the full one cannot fit. */
  shortLabel?: string
  /** Shown alone while the tab is inactive. */
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: 'true' }>
}

/** What a rendered tab element must receive, link or button. */
export type IconTabElementProps = {
  id: string
  role: 'tab'
  'aria-selected': boolean
  'aria-label': string
  'aria-controls'?: string
  tabIndex: number
  'data-slot': 'icon-tab'
  'data-state': 'active' | 'inactive'
  style?: React.CSSProperties
  onKeyDown: (event: React.KeyboardEvent) => void
  onClick: (event: React.MouseEvent) => void
  children: React.ReactNode
}

export type IconTabBarProps = {
  tabs: readonly IconTabBarItem[]
  /** The current tab, or -1 for none. */
  activeIndex: number
  /** Accessible name of the tab list. */
  label: string
  /**
   * Renders one tab, usually the app's router link with `props` spread on
   * it. Without it each tab is a button that calls `onSelect`.
   */
  renderTab?: (
    tab: IconTabBarItem,
    props: IconTabElementProps
  ) => React.ReactNode
  /** Called when a button tab is chosen (no `renderTab`). */
  onSelect?: (index: number) => void
  className?: string
}

/**
 * One row of icon tabs: inactive tabs are icons in an equal share of the
 * row, the active tab adds its label and takes the width it needs, and an
 * underline slides to it. Inside a `TabPagerScope` it registers its tabs,
 * tracks a swipe on the `TabPager` and shows a tapped tab as active at once.
 *
 * Styling reads `--876-tab-bar-*` custom properties with neutral defaults
 * (see tab-bar.css), so each app themes it from its own tokens.
 */
export function IconTabBar({
  tabs,
  activeIndex,
  label,
  renderTab,
  onSelect,
  className,
}: IconTabBarProps) {
  const store = useTabPagerStore()
  const { position, pending } = useTabPagerSnapshot(store)
  const fallbackId = React.useId()
  const baseId = store?.ids.tabList ?? fallbackId

  const active =
    pending !== null && pending < tabs.length ? pending : activeIndex
  const keyList = tabs.map((tab) => tab.key).join('\n')

  React.useEffect(() => {
    store?.setKeys(keyList ? keyList.split('\n') : [])
  }, [store, keyList])
  React.useEffect(() => () => store?.setKeys([]), [store])

  // Measure the row and the labels; sizes come from CSS custom properties.
  const scroller = React.useRef<HTMLDivElement>(null)
  const measures = React.useRef<(HTMLSpanElement | null)[]>([])
  const [metrics, setMetrics] = React.useState<TabBarMetrics | null>(null)
  React.useLayoutEffect(() => {
    const node = scroller.current
    if (!node) return
    const measure = () => {
      const style = getComputedStyle(node)
      const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0
      const padding =
        parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      const next: TabBarMetrics = {
        rowWidth: node.clientWidth - padding,
        labelWidths: keyList
          .split('\n')
          .map(
            (_, i) => measures.current[i]?.getBoundingClientRect().width ?? 0
          ),
        icon: px('--tb-icon'),
        pad: px('--tb-pad'),
        gap: px('--tb-gap'),
        minInactive: px('--tb-min'),
        minLabel: px('--tb-min-label'),
      }
      setMetrics((current) => (sameMetrics(current, next) ? current : next))
    }
    measure()
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    let alive = true
    document.fonts?.ready.then(() => alive && measure())
    return () => {
      alive = false
      observer?.disconnect()
    }
  }, [keyList])

  const layout =
    metrics &&
    metrics.labelWidths.length === tabs.length &&
    metrics.rowWidth > 0 &&
    active !== -1
      ? layoutTabBarAt(metrics, position ?? active)
      : null

  // A row that scrolls keeps the active tab in view.
  const indicatorLeft = layout?.indicator.left ?? 0
  const indicatorWidth = layout?.indicator.width ?? 0
  const overflow = layout?.overflow ?? false
  React.useEffect(() => {
    const node = scroller.current
    if (!node || !overflow || position !== null) return
    const left = indicatorLeft - (node.clientWidth - indicatorWidth) / 2
    node.scrollTo?.({ left: Math.max(0, left), behavior: 'smooth' })
  }, [overflow, indicatorLeft, indicatorWidth, position])

  const onKeyDown = (event: React.KeyboardEvent, i: number) => {
    const last = tabs.length - 1
    const to =
      event.key === 'ArrowRight'
        ? i === last
          ? 0
          : i + 1
        : event.key === 'ArrowLeft'
          ? i === 0
            ? last
            : i - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (to !== null) {
      event.preventDefault()
      const list = event.currentTarget.closest('[role="tablist"]')
      list?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus()
      return
    }
    if (event.key === ' ' && renderTab) {
      event.preventDefault()
      ;(event.currentTarget as HTMLElement).click()
    }
  }

  return (
    <nav aria-label={label} data-slot="icon-tab-bar" className={className}>
      <div
        ref={scroller}
        data-slot="icon-tab-scroller"
        data-overflow={overflow ? 'true' : undefined}
      >
        <div
          role="tablist"
          aria-label={label}
          data-slot="icon-tab-list"
          data-measured={layout ? 'true' : undefined}
          data-dragging={position !== null ? 'true' : undefined}
          style={
            layout?.overflow ? { width: `${layout.contentWidth}px` } : undefined
          }
        >
          {tabs.map((tab, i) => {
            const Icon = tab.icon
            const selected = i === active
            const props: IconTabElementProps = {
              id: `${baseId}-${i}`,
              role: 'tab',
              'aria-selected': selected,
              'aria-label': tab.label,
              'aria-controls': selected && store ? store.ids.panel : undefined,
              tabIndex: selected || (active === -1 && i === 0) ? 0 : -1,
              'data-slot': 'icon-tab',
              'data-state': selected ? 'active' : 'inactive',
              style: layout
                ? ({
                    width: `${layout.widths[i]}px`,
                    '--tab-reveal': layout.reveal[i],
                    '--tab-label-room': `${layout.labelRoom[i]}px`,
                  } as React.CSSProperties)
                : undefined,
              onKeyDown: (event) => onKeyDown(event, i),
              onClick: (event) => {
                if (
                  event.defaultPrevented ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  i === active
                )
                  return
                store?.willNavigate(i)
                if (!renderTab) onSelect?.(i)
              },
              children: (
                <span data-slot="icon-tab-content">
                  <Icon aria-hidden="true" className="icon-tab-icon" />
                  <span data-slot="icon-tab-label">
                    {tab.shortLabel ?? tab.label}
                  </span>
                </span>
              ),
            }
            return (
              <React.Fragment key={tab.key}>
                {renderTab ? (
                  renderTab(tab, props)
                ) : (
                  <button type="button" {...props} />
                )}
              </React.Fragment>
            )
          })}
          {layout ? (
            <span
              aria-hidden="true"
              data-slot="icon-tab-indicator"
              style={{
                width: `${layout.indicator.width}px`,
                transform: `translateX(${layout.indicator.left}px)`,
              }}
            />
          ) : null}
          <span aria-hidden="true" data-slot="icon-tab-measure">
            {tabs.map((tab, i) => (
              <span
                key={tab.key}
                ref={(node) => {
                  measures.current[i] = node
                }}
                data-slot="icon-tab-label-text"
              >
                {tab.shortLabel ?? tab.label}
              </span>
            ))}
          </span>
        </div>
      </div>
    </nav>
  )
}

function sameMetrics(a: TabBarMetrics | null, b: TabBarMetrics) {
  if (!a) return false
  return (
    a.rowWidth === b.rowWidth &&
    a.icon === b.icon &&
    a.pad === b.pad &&
    a.gap === b.gap &&
    a.minInactive === b.minInactive &&
    a.minLabel === b.minLabel &&
    a.labelWidths.length === b.labelWidths.length &&
    a.labelWidths.every((width, i) => width === b.labelWidths[i])
  )
}
