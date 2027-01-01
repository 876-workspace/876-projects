/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLiveRecords } from './use-live-records'

vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  metrics: { count: vi.fn(), distribution: vi.fn() },
}))

const record = (object: string, id: string, state = 'running') => ({
  object,
  id,
  state,
  started_at: 1,
  agent_counts: { queued: 0, running: 0, finished: 0, failed: 0, total: 0 },
})

const list = (data: object[], cursor: string | null) =>
  Response.json({
    data: { object: 'list', url: '', has_more: false, data, cursor },
    error: null,
  })

const requests: string[] = []
let answer: (url: URL) => Response

function serve(handler: (url: URL) => Response) {
  answer = handler
}

const settle = (ms = 100) => act(() => vi.advanceTimersByTimeAsync(ms))
const poll = () => settle(17_000)

describe('useLiveRecords', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    requests.length = 0
    vi.stubGlobal('fetch', async (path: string) => {
      requests.push(decodeURIComponent(path))
      return answer(new URL(path, 'https://projects.example'))
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function orchestrators() {
    return renderHook(() =>
      useLiveRecords({ initial: null, enabled: true, scope: 'team' })
    )
  }

  it('reads the list first and then what changed', async () => {
    serve((url) =>
      url.pathname.endsWith('/changes')
        ? list([record('live.orchestrator', 'b')], 'lc_2')
        : list([record('live.orchestrator', 'a')], 'lc_1')
    )
    const { result, unmount } = orchestrators()
    await settle()
    await poll()

    expect(requests).toEqual([
      '/api/live/orchestrators?scope=team&limit=50',
      '/api/live/changes?since=lc_1&scope=team',
    ])
    expect(result.current.records.map(({ id }) => id)).toEqual(['a', 'b'])
    unmount()
  })

  it.each([
    ['the cursor has expired', () => new Response(null, { status: 410 })],
    ['more changed than one answer holds', () => list([], null)],
  ])('reads the list in the same refresh when %s', async (_name, changes) => {
    serve((url) =>
      url.pathname.endsWith('/changes') ? changes() : list([], 'lc_1')
    )
    const { result, unmount } = orchestrators()
    await settle()
    // Nothing runs, so the next refresh is a minute away.
    await settle(61_000)

    expect(requests.map((path) => path.split('?')[0])).toEqual([
      '/api/live/orchestrators',
      '/api/live/changes',
      '/api/live/orchestrators',
    ])
    expect(result.current.failed).toBe(false)
    unmount()
  })

  it('reads the whole list again after ten minutes', async () => {
    serve(() => list([record('live.orchestrator', 'a')], 'lc_1'))
    const { unmount } = orchestrators()
    await settle()
    requests.length = 0

    vi.setSystemTime(Date.now() + 10 * 60_000)
    window.dispatchEvent(new Event('pointerdown'))
    await settle(1_100)

    expect(requests).toEqual(['/api/live/orchestrators?scope=team&limit=50'])
    unmount()
  })

  // `changes` cannot expand a Goal, so the held name has to survive a poll.
  it('keeps a Goal name on a change and reads again for a new Goal', async () => {
    const goal = { object: 'goal', id: 'g1', key: 'g1', name: 'Ship it' }
    const held = { ...record('live.orchestrator', 'a'), goal }
    let next = 'g1'
    serve((url) =>
      url.pathname.endsWith('/changes')
        ? list([{ ...held, title: 'Moved', goal: next }], 'lc_2')
        : list([held], 'lc_1')
    )
    const expand = ['data.goal']
    const { result, unmount } = renderHook(() =>
      useLiveRecords({ initial: null, enabled: true, scope: 'team', expand })
    )
    await settle()
    await poll()
    expect(result.current.records[0]).toMatchObject({ title: 'Moved', goal })

    next = 'g2'
    await poll()
    expect(requests.at(-1)).toBe(
      '/api/live/orchestrators?scope=team&expand[]=data.goal&limit=50'
    )
    unmount()
  })

  it('holds the agents of one orchestrator and the orchestrator that changed', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/changes'))
        return list(
          [
            record('live.orchestrator', 'root'),
            record('live.agent', 'late', 'finished'),
          ],
          'lc_3'
        )
      return url.searchParams.getAll('state[]').includes('running')
        ? list([record('live.agent', 'busy')], 'lc_1')
        : list([record('live.agent', 'done', 'finished')], 'lc_2')
    })
    const { result, unmount } = renderHook(() =>
      useLiveRecords({ orchestrator: 'root', initial: null, enabled: true })
    )
    await settle()
    await poll()

    expect(requests).toEqual([
      '/api/live/orchestrators/root/agents?state[]=running&state[]=queued&limit=100',
      '/api/live/orchestrators/root/agents?state[]=failed&state[]=finished',
      '/api/live/changes?since=lc_1&orchestrator=root',
    ])
    expect(result.current.records.map(({ id }) => id)).toEqual([
      'busy',
      'done',
      'late',
    ])
    expect(result.current.orchestrator?.id).toBe('root')
    unmount()
  })
})
