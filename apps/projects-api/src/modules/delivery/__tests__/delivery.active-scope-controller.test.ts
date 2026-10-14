import express from 'express'
import request from 'supertest'
import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ scopes: vi.fn() }))
vi.mock('../delivery.active-scope-service.js', () => ({
  listActiveDeliveryScopes: mocks.scopes,
}))
import { listActiveDeliveryScopes } from '../delivery.controller.js'

const data = { items: [], hasMore: false, totalCount: null, generatedAt: 1000 }
beforeEach(() => mocks.scopes.mockResolvedValue({ data, error: null }))
it.each([false, true])(
  'preserves strict legacy lists unless the caller opts into the clock (%s)',
  async (optIn) => {
    const app = express()
    app.get('/:organizationId/scopes', listActiveDeliveryScopes)
    const call = request(app).get('/org_1/scopes?liveDelivery=true')
    if (optIn) call.set('x-projects-projection-clock', 'true')
    const response = await call
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/active-scopes',
        ...(optIn ? { generatedAt: 1000 } : {}),
      },
      error: null,
    })
    expect(data.generatedAt).toBe(1000)
  }
)
