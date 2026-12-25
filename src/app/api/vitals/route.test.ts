import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ signedIn: true }))

vi.mock('@/lib/auth/session', () => ({
  getAuthSession: async () =>
    mocks.signedIn ? { user: { id: 'user_1' } } : { user: null },
  isSignedSession: (session: { user: unknown }) => session.user !== null,
}))

import { POST } from './route'

const batch = {
  route: '/issues/[issueRef]',
  sizeClass: 'compact',
  perfTier: 'lite',
  connection: '4g',
  buildId: 'abc123',
  metrics: [
    { name: 'LCP', value: 1800, rating: 'good' },
    { name: 'CLS', value: 0.02, rating: 'good' },
  ],
}

const timing = {
  name: 'frame-visible',
  value: 420,
  launch: 'browser',
  worker: 'warm',
}

function post(body: unknown) {
  return POST(
    new Request('http://localhost/api/vitals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  mocks.signedIn = true
})

describe('POST /api/vitals', () => {
  it('turns away a signed-out request without logging', async () => {
    // ARRANGE
    mocks.signedIn = false
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    // ACT
    const response = await post(batch)

    // ASSERT
    expect(response.status).toBe(401)
    expect(info).not.toHaveBeenCalled()
  })

  it('logs one structured line for a valid batch', async () => {
    // ARRANGE
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    // ACT
    const response = await post(batch)

    // ASSERT
    expect(response.status).toBe(202)
    expect(info).toHaveBeenCalledTimes(1)
    expect(JSON.parse(info.mock.calls[0][0] as string)).toEqual({
      type: 'web-vitals',
      ...batch,
      timings: [],
    })

    // AFTER
  })

  it('rejects bad input without logging', async () => {
    // ARRANGE
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    // ACT
    const notJson = await post('{nope')
    const unknownMetric = await post({
      ...batch,
      metrics: [{ name: 'FID', value: 1, rating: 'good' }],
    })
    const extraField = await post({ ...batch, userId: 'usr_1' })
    const realPath = await post({ ...batch, route: '/users?id=1' })

    // ASSERT
    expect(notJson.status).toBe(400)
    expect(unknownMetric.status).toBe(400)
    expect(extraField.status).toBe(400)
    expect(realPath.status).toBe(400)
    expect(info).not.toHaveBeenCalled()

    // AFTER
  })

  it('logs the timings of a batch without vitals', async () => {
    // ARRANGE
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const timings = [timing]

    // ACT
    const response = await post({ ...batch, metrics: [], timings })

    // ASSERT
    expect(response.status).toBe(202)
    expect(await response.json()).toMatchObject({ data: { accepted: 1 } })
    expect(JSON.parse(info.mock.calls[0][0] as string).timings).toEqual(timings)

    // AFTER
  })

  it('drops a batch of more than 20 timings', async () => {
    // ARRANGE
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const timings = Array.from({ length: 21 }, () => timing)

    // ACT
    const response = await post({ ...batch, timings })

    // ASSERT
    expect(response.status).toBe(202)
    expect(await response.json()).toMatchObject({ data: { accepted: 0 } })
    expect(info).not.toHaveBeenCalled()

    // AFTER
  })

  it('drops a batch of more than 20 metrics', async () => {
    // ARRANGE
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const metrics = Array.from({ length: 21 }, () => batch.metrics[0])

    // ACT
    const response = await post({ ...batch, metrics })

    // ASSERT
    expect(response.status).toBe(202)
    expect(info).not.toHaveBeenCalled()

    // AFTER
  })
})
