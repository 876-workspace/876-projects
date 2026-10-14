import { afterEach, expect, it, vi } from 'vitest'
import { liveScope, liveWork } from '@/features/live/live-fixtures'
import { fetchLegacyLiveWork, fetchLiveScopes } from './live-snapshot'

afterEach(() => vi.unstubAllGlobals())
const request = () => ({
  signal: new AbortController().signal,
  hard: true,
  etag: '"stale"',
})
function list(data: unknown[], generatedAt?: number) {
  return {
    object: 'list',
    data,
    has_more: false,
    total_count: data.length,
    url: '/delivery/active',
    ...(generatedAt === undefined ? {} : { generatedAt }),
  }
}

it('prefers projection generation over a skewed response header and sends no hard ETag', async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        data: list([liveScope()]),
        meta: { generatedAt: 1000 },
      }),
      {
        headers: { 'x-server-time': '1300' },
      }
    )
  )
  vi.stubGlobal('fetch', fetcher)
  expect(await fetchLiveScopes(false, request())).toMatchObject({
    kind: 'ok',
    serverNow: 1000,
  })
  expect(fetcher.mock.calls[0]![1]).toMatchObject({
    cache: 'no-store',
    headers: undefined,
  })
})
it('calibrates the legacy adapter with its response header', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: list([liveWork()]) }), {
        headers: { 'x-server-time': '1000' },
      })
    )
  )
  expect(await fetchLegacyLiveWork(request())).toMatchObject({
    kind: 'ok',
    serverNow: 1000,
  })
})
it.each([401, 403, 200])(
  'classifies auth response %s including HTML redirects',
  async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('Sign in', {
          status,
          headers: { 'content-type': 'text/html' },
        })
      )
    )
    expect(await fetchLiveScopes(false, request())).toEqual({
      kind: 'auth',
      status,
    })
  }
)
it('does not confuse an HTML server failure with expired auth', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response('Unavailable', {
        status: 503,
        headers: { 'content-type': 'text/html' },
      })
    )
  )
  expect(await fetchLiveScopes(false, request())).toEqual({
    kind: 'error',
    cause: 'server',
    status: 503,
  })
})
it.each(['not json', '{"data":{}}', JSON.stringify({ data: list([]) })])(
  'rejects malformed snapshots and missing clocks',
  async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))
    expect(await fetchLiveScopes(false, request())).toEqual({
      kind: 'error',
      cause: 'invalid-response',
      status: 200,
    })
  }
)
