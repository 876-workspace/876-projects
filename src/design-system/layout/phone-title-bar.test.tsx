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
let observedElements: Element[] = []

class FakeIntersectionObserver {
  constructor(callback: IntersectionObserverCallback) {
    latestCallback = callback as unknown as ObserverCallback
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
})
