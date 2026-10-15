import { describe, expect, it } from 'vitest'
import {
  computeObserverHealth,
  mergeCapabilities,
  type ObserverCorroboration,
  type ObserverStats,
} from './capabilities.js'

const stats: ObserverStats = {
  recognizedEventsTotal: 0,
  recognizedByClass: {},
  malformedEventsTotal: 0,
  lastHeartbeatAt: 1000,
  lastRecognizedEventAt: null,
}

const corroboration: ObserverCorroboration = {
  hasMcpActivity: true,
  hasProcessActivity: false,
  hasOpenTurn: false,
}

const capabilities = [
  { kind: 'tool.*', expected: true, source: 'otlp' },
  { kind: 'model.*', expected: true, source: 'otlp' },
]

describe('computeObserverHealth', () => {
  it('detects a blind observer: healthy heartbeat, zero recognized events, corroborating activity', () => {
    expect(
      computeObserverHealth(
        {
          now: 1100,
          stats,
          capabilities,
          corroboration,
          startedAt: 900,
          stoppedAt: null,
        },
        { heartbeatFreshness: 300, tBlind: 100 }
      )
    ).toBe('blind')
  })

  it.each([
    [null, 0, 'healthy'],
    [null, 200, 'healthy'],
    [201, 0, 'healthy'],
    [200, 0, 'blind'],
    [199, 1, 'healthy'],
  ] as const)(
    'uses a measured blind window %s with %s recognized events',
    (tBlind, recognizedEventsTotal, health) => {
      expect(
        computeObserverHealth(
          {
            now: 1100,
            stats: { ...stats, recognizedEventsTotal },
            capabilities,
            corroboration,
            startedAt: 900,
            stoppedAt: null,
          },
          { heartbeatFreshness: 300, tBlind }
        )
      ).toBe(health)
    }
  )

  it('stays healthy when recognized events flow', () => {
    expect(
      computeObserverHealth({
        now: 1100,
        stats: {
          ...stats,
          recognizedEventsTotal: 41,
          lastRecognizedEventAt: 1099,
        },
        capabilities,
        corroboration,
        startedAt: 900,
        stoppedAt: null,
      })
    ).toBe('healthy')
  })

  it('marks a stale heartbeat lost', () => {
    expect(
      computeObserverHealth({
        now: 2000,
        stats,
        capabilities,
        corroboration,
        startedAt: 900,
        stoppedAt: null,
      })
    ).toBe('lost')
  })

  it('marks a high malformed rate degraded', () => {
    expect(
      computeObserverHealth({
        now: 1100,
        stats: {
          ...stats,
          recognizedEventsTotal: 1,
          malformedEventsTotal: 3,
        },
        capabilities,
        corroboration,
        startedAt: 900,
        stoppedAt: null,
      })
    ).toBe('degraded')
  })

  it('reports unsupported when no runtime events are expected', () => {
    expect(
      computeObserverHealth({
        now: 1100,
        stats,
        capabilities: capabilities.map((c) => ({ ...c, expected: false })),
        corroboration,
        startedAt: 900,
        stoppedAt: null,
      })
    ).toBe('unsupported')
  })

  it('reports stopped and starting lifecycle states', () => {
    const base = {
      now: 1100,
      stats,
      capabilities,
      corroboration,
    }
    expect(
      computeObserverHealth({ ...base, startedAt: 900, stoppedAt: 1050 })
    ).toBe('stopped')
    expect(
      computeObserverHealth({ ...base, startedAt: null, stoppedAt: null })
    ).toBe('starting')
  })

  it('does not call an uncorrelated silent observer blind', () => {
    expect(
      computeObserverHealth({
        now: 1100,
        stats,
        capabilities,
        corroboration: {
          hasMcpActivity: false,
          hasProcessActivity: false,
          hasOpenTurn: false,
        },
        startedAt: 900,
        stoppedAt: null,
      })
    ).toBe('healthy')
  })
})

describe('mergeCapabilities', () => {
  it('lets the adapter narrow, never widen, the baseline', () => {
    expect(
      mergeCapabilities(capabilities, [
        { kind: 'tool.*', expected: false, source: 'otlp' },
        { kind: 'model.*', expected: true, source: 'hook' },
      ])
    ).toEqual([
      { kind: 'tool.*', expected: false, source: 'otlp' },
      { kind: 'model.*', expected: true, source: 'hook' },
    ])
  })
})
