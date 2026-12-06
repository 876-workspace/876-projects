import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ queryPlatformMetrics: vi.fn() }))

vi.mock('./platform-statistics.service.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('./platform-statistics.service.js')
  >()),
  queryPlatformMetrics: mocks.queryPlatformMetrics,
}))
// The real guard is covered by internal-auth.test.ts; here it only has to be mounted.
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) =>
    req.header('x-test-internal') === 'yes'
      ? next()
      : res
          .status(401)
          .json({ data: null, error: { code: 'projects/unauthorized' } }),
}))

import { errorHandler } from '../../http/error-handler.js'
import { createPlatformStatisticsRouter } from './platform-statistics.routes.js'

const app = express()
app.use(express.json())
app.use('/v1/platform', createPlatformStatisticsRouter())
app.use(errorHandler)

const body = { scope: { type: 'platform' }, metrics: [{ key: 'users-active' }] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.queryPlatformMetrics.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

describe('platform metrics routes', () => {
  it('refuses a caller without the internal key', async () => {
    await request(app).post('/v1/platform/metrics/query').send(body).expect(401)
    await request(app).get('/v1/platform/metrics/definitions').expect(401)
    expect(mocks.queryPlatformMetrics).not.toHaveBeenCalled()
  })

  it('answers an operator query', async () => {
    await request(app)
      .post('/v1/platform/metrics/query')
      .set('x-test-internal', 'yes')
      .send(body)
      .expect(200)
    expect(mocks.queryPlatformMetrics).toHaveBeenCalledWith(body)
  })

  it.each([
    ['an organization scope', { ...body, scope: { type: 'organization' } }],
    [
      'an organization breakdown',
      {
        ...body,
        metrics: [
          { key: 'ai-executions-platform', breakdown: 'organization' },
        ],
      },
    ],
    [
      'filters',
      {
        ...body,
        metrics: [{ key: 'ai-executions-platform', filters: { model: 'x' } }],
      },
    ],
  ])('rejects %s', async (_name, payload) => {
    const response = await request(app)
      .post('/v1/platform/metrics/query')
      .set('x-test-internal', 'yes')
      .send(payload)
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(mocks.queryPlatformMetrics).not.toHaveBeenCalled()
  })

  it('lists only definitions that carry the platform scope, aggregate counts or grouped money', async () => {
    const response = await request(app)
      .get('/v1/platform/metrics/definitions')
      .set('x-test-internal', 'yes')
      .expect(200)
    const definitions = response.body.data.data as {
      key: string
      unit: string
      scopes: string[]
    }[]
    expect(definitions.map((d) => d.key).sort()).toEqual([
      'ai-api-equivalent-cost-platform',
      'ai-executions-platform',
      'ai-organizations-by-model',
      'executions-recorded',
      'issues-created',
      'organizations-active',
      'projects-active',
      'users-active',
    ])
    expect(
      definitions.every((d) => d.unit === 'count' || d.unit === 'money')
    ).toBe(true)
    expect(definitions.every((d) => d.scopes.includes('platform'))).toBe(true)
  })
})
