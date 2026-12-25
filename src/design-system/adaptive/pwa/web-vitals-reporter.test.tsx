import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useParams: () => ({}),
}))
vi.mock('next/web-vitals', () => ({ useReportWebVitals: () => {} }))

import { queueTiming, takeTimings } from './timing-queue'
import type { Timing } from './vitals'
import { WebVitalsReporter } from './web-vitals-reporter'

const timing: Timing = {
  name: 'frame-visible',
  value: 420,
  launch: 'browser',
  worker: 'cold',
}

const sendBeacon = vi.fn()

async function sent(call = 0) {
  return JSON.parse(await (sendBeacon.mock.calls[call][1] as Blob).text())
}

beforeEach(() => {
  mocks.pathname = '/'
  takeTimings()
  sendBeacon.mockReset()
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: sendBeacon,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('WebVitalsReporter timings', () => {
  it('sends them with the page view a navigation ends', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const view = render(<WebVitalsReporter />)

    queueTiming(timing)
    mocks.pathname = '/issues'
    view.rerender(<WebVitalsReporter />)

    expect(sendBeacon).toHaveBeenCalledTimes(1)
    expect(await sent()).toMatchObject({
      route: '/',
      metrics: [],
      timings: [timing],
    })
  })

  it('sends them when the page is hidden', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    render(<WebVitalsReporter />)

    queueTiming(timing)
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))

    expect(sendBeacon).toHaveBeenCalledTimes(1)
  })

  it('drops them for a page view outside the sample', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    render(<WebVitalsReporter />)

    queueTiming(timing)
    window.dispatchEvent(new Event('pagehide'))

    expect(sendBeacon).not.toHaveBeenCalled()
    expect(takeTimings()).toEqual([])
  })
})
