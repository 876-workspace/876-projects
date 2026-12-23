// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readLastUsageSummary,
  writeLastUsageSummary,
} from './last-usage-summary'
import {
  USAGE_FIXTURES,
  USAGE_NOW,
  usageAccount,
  usageLimit,
} from './usage-fixtures'
import { useUsageSummary } from './use-usage-summary'

vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  metrics: { count: vi.fn(), distribution: vi.fn() },
}))

const viewer = { orgId: 'org_1', userId: 'usr_1' }
const stored = USAGE_FIXTURES.claudeOnTrack
const latest = USAGE_FIXTURES.allFresh
const fetchMock = vi.fn<typeof globalThis.fetch>()

const ok = (summary: unknown = latest) =>
  Response.json({ data: summary, error: null })
const refusal = (status: number) => Response.json({ error: 'No.' }, { status })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(USAGE_NOW * 1000)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const start = (user = viewer) => renderHook(() => useUsageSummary(user))
const settle = (ms = 100) => act(() => vi.advanceTimersByTimeAsync(ms))
/** No answer until the request is aborted, like a connection that hangs. */
const hang = (_input: unknown, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) =>
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('aborted', 'AbortError'))
    )
  )

describe('first request', () => {
  it('is loading with nothing stored', async () => {
    fetchMock.mockImplementation(hang)
    const { result } = start()
    expect(result.current).toMatchObject({ phase: 'loading', summary: null })
    await settle()
    expect(result.current).toMatchObject({
      phase: 'loading',
      summary: null,
      old: false,
    })
  })

  it('shows the stored reading as old', async () => {
    writeLastUsageSummary(viewer, stored, USAGE_NOW - 60)
    fetchMock.mockImplementation(hang)
    const { result } = start()
    await settle()
    expect(result.current).toMatchObject({
      phase: 'ready',
      old: true,
      refreshFailed: false,
      receivedAt: USAGE_NOW - 60,
    })
    expect(result.current.summary?.ring.percent).toBe(85)
  })

  it('settles a stored limit that has reset', async () => {
    const reset = {
      ...stored,
      accounts: [
        usageAccount({
          limits: [usageLimit({ usedPercent: 85, resetsAt: USAGE_NOW - 1 })],
        }),
      ],
    }
    writeLastUsageSummary(viewer, reset, USAGE_NOW - 60)
    fetchMock.mockImplementation(hang)
    const { result } = start()
    await settle()
    expect(result.current.summary?.ring.percent).toBeNull()
  })
})

it('replaces the stored reading and keeps the new one', async () => {
  writeLastUsageSummary(viewer, stored, USAGE_NOW - 60)
  fetchMock.mockImplementation(async () => ok())
  const { result } = start()
  await settle()
  expect(result.current).toMatchObject({
    phase: 'ready',
    old: false,
    receivedAt: USAGE_NOW,
  })
  expect(result.current.summary?.ring.percent).toBe(40)
  expect(readLastUsageSummary(viewer, USAGE_NOW)?.summary.ring.percent).toBe(40)
})

describe.each([
  ['a server error', async () => refusal(503), 100],
  ['an ended session', async () => refusal(401), 100],
  ['a lost connection', () => Promise.reject(new TypeError('network')), 100],
  ['a timeout', hang, 10_200],
])('%s', (_name, answer, wait) => {
  it('is failed without a summary', async () => {
    fetchMock.mockImplementation(answer as typeof hang)
    const { result } = start()
    await settle(wait)
    expect(result.current).toMatchObject({
      phase: 'failed',
      summary: null,
      old: false,
      refreshFailed: true,
    })
  })

  it('keeps the last summary as old', async () => {
    fetchMock.mockImplementationOnce(async () => ok())
    fetchMock.mockImplementation(answer as typeof hang)
    const { result } = start()
    await settle()
    expect(result.current.old).toBe(false)
    act(() => result.current.refresh())
    await settle(wait)
    expect(result.current).toMatchObject({
      phase: 'ready',
      old: true,
      refreshFailed: true,
    })
    expect(result.current.summary?.ring.percent).toBe(40)
  })
})

it('retries a failure after two seconds', async () => {
  fetchMock.mockImplementationOnce(async () => refusal(503))
  fetchMock.mockImplementation(async () => ok())
  const { result } = start()
  await settle()
  expect(result.current.phase).toBe('failed')
  await settle(2_100)
  expect(result.current).toMatchObject({ phase: 'ready', old: false })
})

describe('refused access', () => {
  it('shows nothing and forgets the stored reading', async () => {
    writeLastUsageSummary(viewer, stored, USAGE_NOW - 60)
    fetchMock.mockImplementation(async () => refusal(403))
    const { result } = start()
    await settle()
    expect(result.current).toMatchObject({
      phase: 'denied',
      summary: null,
      old: false,
    })
    expect(readLastUsageSummary(viewer, USAGE_NOW)).toBeNull()
  })

  it('stays hidden through a later failure and returns with an answer', async () => {
    fetchMock.mockImplementationOnce(async () => ok())
    fetchMock.mockImplementationOnce(async () => refusal(403))
    fetchMock.mockImplementationOnce(async () => refusal(503))
    fetchMock.mockImplementation(async () => ok())
    const { result } = start()
    await settle()
    act(() => result.current.refresh())
    await settle()
    expect(result.current.phase).toBe('denied')
    act(() => result.current.refresh())
    await settle()
    expect(result.current).toMatchObject({ phase: 'denied', summary: null })
    await settle(2_100)
    expect(result.current.phase).toBe('ready')
  })
})

it("never shows another user's stored reading", async () => {
  writeLastUsageSummary(viewer, stored, USAGE_NOW - 60)
  fetchMock.mockImplementation(hang)
  const { result } = start({ ...viewer, userId: 'usr_2' })
  await settle()
  expect(result.current).toMatchObject({ phase: 'loading', summary: null })
})
