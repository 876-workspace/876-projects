import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'

const service = vi.hoisted(() => ({ listRuns: vi.fn() }))
vi.mock('./delivery.service.js', () => service)
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
  requireOperatorReadOrInternal: (
    _req: unknown,
    _res: unknown,
    next: () => void
  ) => next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
import { createDeliveryRouter } from './delivery.routes.js'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(errorHandler)
  return instance
}
const path = '/v1/organizations/org/delivery/issues/issue/runs'
beforeEach(() => vi.clearAllMocks())

describe('bounded delivery reads', () => {
  it('fetches one extra run to report truncation without returning it', async () => {
    service.listRuns.mockResolvedValue({
      data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      error: null,
    })
    const response = await request(app()).get(`${path}?limit=2`)
    expect(response.status).toBe(200)
    expect(service.listRuns).toHaveBeenCalledWith('org', 'issue', 'product', 3)
    expect(response.body.data.data).toEqual([{ id: 'a' }, { id: 'b' }])
    expect(response.body.data.has_more).toBe(true)
  })

  it('reports the end of a bounded list', async () => {
    service.listRuns.mockResolvedValue({ data: [{ id: 'a' }], error: null })
    const response = await request(app()).get(`${path}?limit=2`)
    expect(response.status).toBe(200)
    expect(response.body.data.has_more).toBe(false)
  })

  it.each(['0', '101', '1.5', 'nope'])(
    'rejects invalid limit %s before fetching runs',
    async (limit) => {
      const response = await request(app()).get(`${path}?limit=${limit}`)
      expect(response.status).toBe(400)
      expect(service.listRuns).not.toHaveBeenCalled()
    }
  )
})
