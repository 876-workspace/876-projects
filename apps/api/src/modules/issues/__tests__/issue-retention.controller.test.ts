import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  count: vi.fn(),
  owner: vi.fn(),
}))
vi.mock('../issue-retention.repository.js', () => ({
  eligibleCount: mocks.count,
  getPolicy: mocks.get,
  setPolicy: mocks.set,
}))
vi.mock('../../teams/teams.controller.js', () => ({
  teamContext: () => ({
    principal: { tenantId: 'tenant_1', membershipId: 'm_1' },
  }),
  teamEndpoint: (callback: (...args: never[]) => unknown) => callback,
}))
vi.mock('../../teams/teams.service.js', () => ({
  assertTeamOwner: mocks.owner,
}))

const controller = await import('../issue-retention.controller.js')
const { errorHandler } = await import('../../../http/error-handler.js')
const app = express()
app.use(express.json())
app.get('/team/:teamId/policy', controller.get)
app.post('/team/:teamId/policy/preview', controller.preview)
app.put('/team/:teamId/policy', controller.put)
app.use(errorHandler)

const base = '/team/team_1/policy'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.owner.mockResolvedValue(null)
  mocks.get.mockResolvedValue({ issueArchiveRetentionDays: null })
  mocks.count.mockResolvedValue(3)
  mocks.set.mockResolvedValue({ count: 1 })
})

describe('Team retention management', () => {
  it('allows a team owner to preview scope without enabling retention', async () => {
    await request(app)
      .get(base)
      .expect(200, { data: { days: null }, error: null })
    const result = await request(app)
      .post(base + '/preview')
      .send({ days: 21 })
      .expect(200)
    expect(result.body.data).toMatchObject({ eligible: 3, days: 21 })
    expect(mocks.owner).toHaveBeenCalled()
    expect(mocks.count).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', teamId: 'team_1' },
      21,
      expect.any(Number)
    )
    expect(mocks.set).not.toHaveBeenCalled()
  })
  it('rejects changed or missing preview counts before applying a policy', async () => {
    await request(app)
      .put(base)
      .send({ days: 21, expectedDays: null, previewCount: null })
      .expect(409)
    await request(app)
      .put(base)
      .send({ days: 21, expectedDays: null, previewCount: 2 })
      .expect(409)
    expect(mocks.set).not.toHaveBeenCalled()
    await request(app)
      .put(base)
      .send({ days: 21, expectedDays: null, previewCount: 3 })
      .expect(200)
    expect(mocks.set).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', teamId: 'team_1' },
      21,
      null,
      expect.any(Number)
    )
  })
  it('can turn off retention but will not replace a newer policy', async () => {
    mocks.set.mockResolvedValue({ count: 0 })
    await request(app)
      .put(base)
      .send({ days: null, expectedDays: 21, previewCount: null })
      .expect(409)
    expect(mocks.count).not.toHaveBeenCalled()
  })
})
