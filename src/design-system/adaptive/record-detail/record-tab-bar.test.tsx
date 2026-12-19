// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Clock, MapPin, Monitor, User } from '@/components/ui/icons'
import { TabPagerScope } from '@/components/ui/tab-bar'

import {
  RecordTabBar,
  RecordTabPager,
  tabIndexForPath,
  type RecordTabBarItem,
} from './record-tab-bar'

const route = vi.hoisted(() => ({ pathname: '/users/john', push: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: route.push, replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const tabs: RecordTabBarItem[] = [
  { label: 'Overview', icon: User, href: '/users/john', exact: true },
  { label: 'Addresses', icon: MapPin, href: '/users/john/addresses' },
  {
    label: 'Sign-in & devices',
    phoneLabel: 'Devices',
    icon: Monitor,
    href: '/users/john/sessions',
  },
  { label: 'Activity', icon: Clock, href: '/users/john/activity' },
]

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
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
})
beforeEach(() => {
  route.pathname = '/users/john'
  route.push.mockReset()
})
afterEach(() => {
  cleanup()
  setWidth(1024)
})

describe('record tab bar', () => {
  it('keeps the labelled route tabs on expanded', () => {
    setWidth(1280)
    render(<RecordTabBar tabs={tabs} />)
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Overview',
      'Addresses',
      'Sign-in & devices',
      'Activity',
    ])
  })

  it('shows what the page passes for medium and expanded', () => {
    setWidth(1280)
    render(<RecordTabBar tabs={tabs} regular={<p>Card tabs</p>} />)
    expect(screen.getByText('Card tabs')).toBeInTheDocument()
  })

  it('renders icon tabs as links on compact', () => {
    setWidth(393)
    route.pathname = '/users/john/sessions'
    render(<RecordTabBar tabs={tabs} label="User sections" />)
    expect(screen.getByRole('tablist', { name: 'User sections' })).toBeVisible()
    const active = screen.getByRole('tab', { selected: true })
    expect(active).toHaveAccessibleName('Sign-in & devices')
    expect(active).toHaveTextContent('Devices')
    expect(active).toHaveAttribute('href', '/users/john/sessions')
  })

  it('navigates to the next tab on a left swipe over the content', () => {
    setWidth(393)
    const { container } = render(
      <TabPagerScope>
        <RecordTabBar tabs={tabs} />
        <RecordTabPager>
          <p>Panel</p>
        </RecordTabPager>
      </TabPagerScope>
    )
    const pager = container.querySelector(
      '[data-slot="tab-pager"]'
    ) as HTMLElement
    expect(pager).toHaveAttribute('data-swipe', 'true')
    Object.defineProperty(pager, 'clientWidth', { value: 393 })
    const base = { pointerId: 1, pointerType: 'touch', isPrimary: true }
    const panel = screen.getByText('Panel')
    fireEvent.pointerDown(panel, { ...base, clientX: 300, clientY: 300 })
    for (const x of [240, 180, 120, 60])
      fireEvent.pointerMove(panel, { ...base, clientX: x, clientY: 302 })
    fireEvent.pointerUp(panel, { ...base, clientX: 60, clientY: 302 })
    expect(route.push).toHaveBeenCalledWith('/users/john/addresses')
  })

  it('does not swipe on a page nested under a tab', () => {
    setWidth(393)
    route.pathname = '/users/john/edit'
    const { container } = render(
      <TabPagerScope>
        <RecordTabBar tabs={tabs} />
        <RecordTabPager>
          <p>Panel</p>
        </RecordTabPager>
      </TabPagerScope>
    )
    expect(
      container.querySelector('[data-slot="tab-pager"]')
    ).not.toHaveAttribute('data-swipe')
  })
})

describe('tabIndexForPath', () => {
  const hrefs = ['/orgs/a', '/orgs/a/billing', '/orgs/a/billing/subscriptions']
  it('picks the exact or longest matching tab', () => {
    expect(tabIndexForPath(hrefs, '/orgs/a')).toBe(0)
    expect(tabIndexForPath(hrefs, '/orgs/a/billing')).toBe(1)
    expect(tabIndexForPath(hrefs, '/orgs/a/billing/subscriptions/x')).toBe(2)
    expect(tabIndexForPath(hrefs, '/users/b')).toBe(-1)
  })
})
