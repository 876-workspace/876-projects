import { expect, it, vi } from 'vitest'
import { createRetryAfterFetch } from './retry-after.js'

it('honours Retry-After with jitter without replaying the failed POST', async () => {
  let now = 1000
  const sleep = vi.fn(async (ms: number) => {
    now += ms
  })
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(null, { status: 503, headers: { 'Retry-After': '5' } })
    )
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
  const request = createRetryAfterFetch(
    fetcher,
    () => now,
    () => 0.5,
    sleep
  )
  const url = 'https://projects.example/heartbeat'
  expect((await request(url, { method: 'POST' })).status).toBe(503)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect((await request(url, { method: 'POST' })).status).toBe(200)
  expect(sleep).toHaveBeenCalledWith(5500, undefined)
  expect(fetcher).toHaveBeenCalledTimes(2)
})
