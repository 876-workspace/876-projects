/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { usePathname } = vi.hoisted(() => ({
  usePathname: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname,
}))

import { PhoneTitleBar } from './phone-title-bar'

type ObserverCallback = (entries: Partial<IntersectionObserverEntry>[]) => void

let latestCallback: ObserverCallback | null = null
let latestOptions: IntersectionObserverInit | undefined
let observedElements: Element[] = []

class FakeIntersectionObserver {
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    latestCallback = callback as unknown as ObserverCallback
    latestOptions = options
  }
  observe(element: Element) {
    observedElements.push(element)
  }
  disconnect() {
    observedElements = []
  }
  unobserve() {}
  takeRecords() {
    return []
  }
  readonly root = null
  readonly rootMargin = ''
  readonly thresholds = [0]
}

describe('PhoneTitleBar', () => {
  const originalIO = globalThis.IntersectionObserver

  beforeEach(() => {
    latestCallback = null
    latestOptions = undefined
    observedElements = []
    globalThis.IntersectionObserver =
      FakeIntersectionObserver as unknown as typeof IntersectionObserver
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 200, 36),
    ] as unknown as DOMRectList)
  })

  afterEach(() => {
    cleanup()
    globalThis.IntersectionObserver = originalIO
    vi.restoreAllMocks()
  })

  it('fades in the collapsed centred title when the page h1 scrolls out of view', () => {
    usePathname.mockReturnValue('/projects')
    const { container } = render(
      <main data-console-main="">
        <PhoneTitleBar />
        <h1 className="text-title">Projects</h1>
      </main>
    )

    const bar = container.querySelector('[data-slot="phone-title-bar"]')
    expect(bar).toHaveAttribute('data-visible', 'false')
    expect(observedElements).toHaveLength(1)

    act(() => {
      latestCallback?.([
        {
          isIntersecting: false,
          boundingClientRect: { top: -20 } as DOMRectReadOnly,
        },
      ])
    })

    expect(bar).toHaveAttribute('data-visible', 'true')
    expect(bar).toHaveTextContent('Projects')

    act(() => {
      latestCallback?.([
        {
          isIntersecting: true,
          boundingClientRect: { top: 24 } as DOMRectReadOnly,
        },
      ])
    })

    expect(bar).toHaveAttribute('data-visible', 'false')
  })

  it('respects data-phone-collapse="off" on any heading', () => {
    usePathname.mockReturnValue('/')
    render(
      <main data-console-main="">
        <PhoneTitleBar />
        <h1 data-phone-collapse="off">Home</h1>
      </main>
    )

    expect(observedElements).toHaveLength(0)
  })

  it('observes against the viewport when main is not an overflow scroller and against main when it is', () => {
    usePathname.mockReturnValue('/projects')
    const { rerender } = render(
      <div>
        <main data-console-main="">
          <h1 data-slot="page-title" className="text-title">
            <button type="button">Active projects</button>
          </h1>
        </main>
        <PhoneTitleBar />
      </div>
    )

    expect(latestOptions?.root).toBeNull()

    act(() => {
      latestCallback?.([
        {
          isIntersecting: false,
          boundingClientRect: { top: -16 } as DOMRectReadOnly,
        },
      ])
    })

    const bar = document.querySelector('[data-slot="phone-title-bar"]')
    expect(bar).toHaveAttribute('data-visible', 'true')
    expect(bar).toHaveTextContent('Active projects')

    usePathname.mockReturnValue('/my-work')
    rerender(
      <div>
        <main data-console-main="" style={{ overflowY: 'auto' }}>
          <h1 data-slot="page-title" className="text-title">
            My Work
          </h1>
        </main>
        <PhoneTitleBar />
      </div>
    )

    expect(latestOptions?.root).toBe(
      document.querySelector('[data-console-main]')
    )
  })
})
