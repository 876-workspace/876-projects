import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { takeTimings } from '@/design-system/adaptive/pwa/timing-queue'

async function freshDocument() {
  vi.resetModules()
  const [{ markTiming }, queue] = await Promise.all([
    import('./browser-timing.js'),
    import('@/design-system/adaptive/pwa/timing-queue'),
  ])
  return { markTiming, takeTimings: queue.takeTimings }
}

type Loaded = {
  name?: string
  serverTiming?: { name: string; description: string }[]
}

function stubPerformance({
  entry,
  paint,
  now = 900,
}: { entry?: Loaded; paint?: number; now?: number } = {}) {
  vi.stubGlobal('performance', {
    now: () => now,
    getEntriesByType: () => (entry ? [entry] : []),
    getEntriesByName: () => (paint === undefined ? [] : [{ startTime: paint }]),
  })
}

beforeEach(() => {
  takeTimings()
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => vi.unstubAllGlobals())

describe('markTiming', () => {
  it('takes the first paint for the frame, once', async () => {
    stubPerformance({ paint: 312.4 })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('frame-visible')
    markTiming('frame-visible')

    expect(takeTimings()).toEqual([
      {
        name: 'frame-visible',
        value: 312,
        launch: 'browser',
        worker: 'unknown',
      },
    ])
  })

  it('falls back to the current time without a paint entry', async () => {
    stubPerformance({ now: 640 })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('frame-visible')

    expect(takeTimings()).toMatchObject([{ value: 640 }])
  })

  it('skips a frame reached by an in-app move', async () => {
    stubPerformance({
      paint: 100,
      entry: { name: 'https://projects.test/login' },
    })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('frame-visible')

    expect(takeTimings()).toEqual([])
  })

  it('measures an in-app move from its start', async () => {
    stubPerformance({ now: 900 })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('navigation-ready', 250)

    expect(takeTimings()).toMatchObject([
      { name: 'navigation-ready', value: 650 },
    ])
  })

  it.each([
    ['cold', 'cold'],
    ['warm-7', 'warm'],
    ['odd', 'unknown'],
  ])('reads the Worker state %s as %s', async (description, worker) => {
    stubPerformance({
      entry: { serverTiming: [{ name: 'worker', description }] },
    })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('navigation-feedback', 880)

    expect(takeTimings()).toMatchObject([{ worker }])
  })

  it('reports an installed app', async () => {
    stubPerformance()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('navigation-feedback', 880)

    expect(takeTimings()).toMatchObject([{ launch: 'installed' }])
  })

  it('drops a wait too long to be a measurement', async () => {
    stubPerformance({ now: 200_000 })
    const { markTiming, takeTimings } = await freshDocument()

    markTiming('navigation-ready')

    expect(takeTimings()).toEqual([])
  })
})
