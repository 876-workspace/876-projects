import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as React from 'react'

import {
  ClockIcon,
  MapIcon,
  ComputerDesktopIcon,
  UserIcon,
} from '@heroicons/react/24/outline'

import { IconTabBar, type IconTabBarItem } from './icon-tab-bar'
import { TabPager, TabPagerScope } from './tab-pager'

const tabs: IconTabBarItem[] = [
  { key: '/u', label: 'Overview', icon: UserIcon },
  { key: '/u/activity', label: 'Activity', icon: ClockIcon },
  { key: '/u/addresses', label: 'Addresses', icon: MapIcon },
  {
    key: '/u/sessions',
    label: 'Sign-in & devices',
    shortLabel: 'Devices',
    icon: ComputerDesktopIcon,
  },
]

beforeAll(() => {
  // jsdom has no PointerEvent; a MouseEvent with the pointer fields will do.
  if (typeof window.PointerEvent === 'undefined') {
    class PointerEventPolyfill extends MouseEvent {
      pointerId: number
      pointerType: string
      isPrimary: boolean
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 1
        this.pointerType = init.pointerType ?? 'mouse'
        this.isPrimary = init.isPrimary ?? true
      }
    }
    window.PointerEvent = PointerEventPolyfill as typeof PointerEvent
  }
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 393,
  })
})

afterEach(cleanup)

describe('IconTabBar', () => {
  it('renders tabs with accessible names and the short label', () => {
    render(<IconTabBar tabs={tabs} activeIndex={1} label="User sections" />)
    expect(
      screen.getByRole('tablist', { name: 'User sections' })
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('tab').map((tab) => tab.getAttribute('aria-label'))
    ).toEqual(['Overview', 'Activity', 'Addresses', 'Sign-in & devices'])
    const active = screen.getByRole('tab', { selected: true })
    expect(active).toHaveAccessibleName('Activity')
    expect(active).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
      'tabindex',
      '-1'
    )
    expect(
      screen.getByRole('tab', { name: 'Sign-in & devices' })
    ).toHaveTextContent('Devices')
  })

  it('calls onSelect for button tabs', () => {
    const onSelect = vi.fn()
    render(
      <IconTabBar
        tabs={tabs}
        activeIndex={0}
        label="Tabs"
        onSelect={onSelect}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Addresses' }))
    expect(onSelect).toHaveBeenCalledWith(2)
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('renders through renderTab, e.g. as links', () => {
    render(
      <IconTabBar
        tabs={tabs}
        activeIndex={0}
        label="Tabs"
        renderTab={(tab, props) => <a href={tab.key} {...props} />}
      />
    )
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute(
      'href',
      '/u/activity'
    )
  })

  it('moves focus with the arrow keys, Home and End', () => {
    render(<IconTabBar tabs={tabs} activeIndex={0} label="Tabs" />)
    const overview = screen.getByRole('tab', { name: 'Overview' })
    overview.focus()
    fireEvent.keyDown(overview, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Sign-in & devices' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(overview).toHaveFocus()
    fireEvent.keyDown(overview, { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Sign-in & devices' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(overview).toHaveFocus()
  })
})

function Harness({
  initial = 0,
  enabled = true,
  onNavigate,
}: {
  initial?: number
  enabled?: boolean
  onNavigate: (index: number) => void
}) {
  return (
    <TabPagerScope>
      <IconTabBar tabs={tabs} activeIndex={initial} label="Tabs" />
      <TabPager
        activeIndex={initial}
        routeKey={tabs[initial]!.key}
        enabled={enabled}
        onNavigate={onNavigate}
      >
        <p>Panel</p>
        <div data-testid="scroller" style={{ overflowX: 'auto' }} />
      </TabPager>
    </TabPagerScope>
  )
}

function renderPager(
  props: Partial<React.ComponentProps<typeof Harness>> = {}
) {
  const onNavigate = vi.fn()
  const utils = render(<Harness onNavigate={onNavigate} {...props} />)
  const pager = utils.container.querySelector(
    '[data-slot="tab-pager"]'
  ) as HTMLElement
  Object.defineProperty(pager, 'clientWidth', {
    configurable: true,
    value: 393,
  })
  return { pager, onNavigate }
}

function swipe(target: Element, from: number, to: number, steps = 4) {
  const base = { pointerId: 1, pointerType: 'touch', isPrimary: true }
  fireEvent.pointerDown(target, { ...base, clientX: from, clientY: 300 })
  for (let i = 1; i <= steps; i++)
    fireEvent.pointerMove(target, {
      ...base,
      clientX: from + ((to - from) * i) / steps,
      clientY: 302,
    })
  fireEvent.pointerUp(target, { ...base, clientX: to, clientY: 302 })
}

describe('TabPager', () => {
  it('links the active tab to the panel', () => {
    renderPager()
    const panel = screen.getByRole('tabpanel')
    const active = screen.getByRole('tab', { selected: true })
    expect(active).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', active.id)
  })

  it('turns swiping on only when enabled', () => {
    expect(renderPager().pager).toHaveAttribute('data-swipe', 'true')
    cleanup()
    expect(renderPager({ enabled: false }).pager).not.toHaveAttribute(
      'data-swipe'
    )
  })

  it('goes to the next tab on a left swipe and shows it as pending', () => {
    const { pager, onNavigate } = renderPager()
    swipe(screen.getByText('Panel'), 300, 60)
    expect(onNavigate).toHaveBeenCalledWith(1)
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(pager).not.toHaveAttribute('data-dragging')
  })

  it('goes to the previous tab on a right swipe', () => {
    const { onNavigate } = renderPager({ initial: 2 })
    swipe(screen.getByText('Panel'), 60, 300)
    expect(onNavigate).toHaveBeenCalledWith(1)
  })

  it('stays on the first tab when pulled past the start', () => {
    const { onNavigate } = renderPager()
    swipe(screen.getByText('Panel'), 60, 360)
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('leaves vertical scrolls, edge swipes and inner scrollers alone', () => {
    const { onNavigate } = renderPager()
    const panel = screen.getByText('Panel')
    const base = { pointerId: 1, pointerType: 'touch', isPrimary: true }
    fireEvent.pointerDown(panel, { ...base, clientX: 200, clientY: 300 })
    fireEvent.pointerMove(panel, { ...base, clientX: 190, clientY: 200 })
    fireEvent.pointerMove(panel, { ...base, clientX: 20, clientY: 190 })
    fireEvent.pointerUp(panel, { ...base, clientX: 20, clientY: 190 })
    swipe(panel, 10, 300)
    const scroller = screen.getByTestId('scroller')
    Object.defineProperty(scroller, 'scrollWidth', { value: 800 })
    Object.defineProperty(scroller, 'clientWidth', { value: 300 })
    swipe(scroller, 300, 40)
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('ignores mouse drags', () => {
    const { onNavigate } = renderPager()
    const panel = screen.getByText('Panel')
    const base = { pointerId: 1, pointerType: 'mouse', isPrimary: true }
    fireEvent.pointerDown(panel, { ...base, clientX: 300, clientY: 300 })
    fireEvent.pointerMove(panel, { ...base, clientX: 60, clientY: 300 })
    fireEvent.pointerUp(panel, { ...base, clientX: 60, clientY: 300 })
    expect(onNavigate).not.toHaveBeenCalled()
  })
})
