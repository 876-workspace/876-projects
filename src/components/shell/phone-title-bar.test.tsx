/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { usePathname } = vi.hoisted(() => ({
  usePathname: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname,
}))

import { PhoneTitleBar } from './phone-title-bar.js'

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
    globalThis.IntersectionObserver = originalIO
    vi.restoreAllMocks()
  })

  it('fades in the collapsed centred title when the page h1 scrolls out of view', () => {
    usePathname.mockReturnValue('/projects')
    const { container } = render(
      <div className="projects-main">
        <PhoneTitleBar />
        <h1 className="projects-page-title">Projects</h1>
      </div>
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

  it('keeps Home with a plain scrolling title instead of collapsing', () => {
    usePathname.mockReturnValue('/')
    const { container } = render(
      <div className="projects-main">
        <PhoneTitleBar />
        <h1 className="projects-page-title">Good morning, Raheem</h1>
      </div>
    )

    const bar = container.querySelector('[data-slot="phone-title-bar"]')
    expect(observedElements).toHaveLength(0)
    expect(bar).toHaveAttribute('data-visible', 'false')
  })

  it('respects data-phone-collapse="off" on any heading', () => {
    usePathname.mockReturnValue('/issues')
    render(
      <div className="projects-main">
        <PhoneTitleBar />
        <h1 data-phone-collapse="off">Issues</h1>
      </div>
    )

    expect(observedElements).toHaveLength(0)
  })

  it('batches MutationObserver callbacks into one requestAnimationFrame per frame', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    let nextFrameId = 1
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        const id = nextFrameId++
        frames.set(id, callback)
        return id
      })

    usePathname.mockReturnValue('/projects')
    const { container } = render(
      <div className="projects-main">
        <PhoneTitleBar />
      </div>
    )

    const main = container.querySelector('.projects-main')!
    const querySpy = vi.spyOn(main, 'querySelectorAll')
    querySpy.mockClear()

    // Two separate mutation deliveries before the frame flushes.
    const filler = document.createElement('div')
    main.appendChild(filler)
    await Promise.resolve()

    const heading = document.createElement('h1')
    heading.textContent = 'Streamed Projects'
    main.appendChild(heading)
    await Promise.resolve()

    expect(rafSpy).toHaveBeenCalledTimes(1)
    expect(querySpy).not.toHaveBeenCalled()
    expect(observedElements).toHaveLength(0)

    act(() => {
      const pending = Array.from(frames.values())
      frames.clear()
      for (const callback of pending) callback(16)
    })

    expect(querySpy).toHaveBeenCalledTimes(1)
    expect(observedElements).toEqual([heading])
  })

  it('cancels a pending animation frame on cleanup', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.set(42, callback)
        return 42
      })
    const cancelSpy = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id) => {
        frames.delete(id)
      })

    usePathname.mockReturnValue('/projects')
    const { container, unmount } = render(
      <div className="projects-main">
        <PhoneTitleBar />
      </div>
    )

    const main = container.querySelector('.projects-main')!
    main.appendChild(document.createElement('div'))
    await Promise.resolve()

    expect(rafSpy).toHaveBeenCalledTimes(1)
    expect(frames.has(42)).toBe(true)

    unmount()

    expect(cancelSpy).toHaveBeenCalledWith(42)
    expect(frames.size).toBe(0)
  })
})
