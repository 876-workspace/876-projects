import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  policy: vi.fn(),
  preview: vi.fn(),
  save: vi.fn(),
  states: vi.fn(),
  memberType: 'member',
}))
vi.mock('../issue-auto-close.repository.js', () => ({
  getAutoClosePolicy: mocks.policy,
  previewAutoClose: mocks.preview,
  saveAutoClosePolicy: mocks.save,
  isClosedCategory: (value: string) =>
    value === 'completed' || value === 'canceled',
  isOpenCategory: (value: string) => value === 'unstarted',
}))
vi.mock('../../teams/teams.service.js', () => ({
  assertTeamOwner: mocks.owner,
  TeamOperationError: class TeamOperationError extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))
vi.mock('../../teams/teams.controller.js', () => ({
  teamContext: () => ({
    principal: { tenantId: 'tenant_1', memberType: mocks.memberType },
  }),
  teamEndpoint:
    (fn: (req: express.Request, res: express.Response) => unknown) =>
    async (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      try {
        await fn(req, res)
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'projects/forbidden'
        )
          return res
            .status(403)
            .json({ data: null, error: getError('projects/forbidden') })
        next(error)
      }
    },
}))
vi.mock('../../work-structure/work-structure.service.js', () => ({
  listEffectiveWorkflowStates: mocks.states,
}))

const controller = await import('../issue-auto-close.controller.js')
const { errorHandler } = await import('../../../http/error-handler.js')
const app = express()
app.use(express.json())
app.get('/t/:teamId', controller.get)
app.post('/t/:teamId/preview', controller.preview)
app.put('/t/:teamId', controller.put)
app.use(errorHandler)

const policy = {
  days: 90,
  eligibleStateIds: ['todo'],
  destinationStateId: 'closed',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.memberType = 'member'
  mocks.owner.mockResolvedValue(null)
  mocks.policy.mockResolvedValue({ policy: null, revision: 0 })
  mocks.preview.mockResolvedValue({
    checkedAt: 17300000,
    eligible: 2,
    sample: [],
  })
  mocks.save.mockResolvedValue(1)
  mocks.states.mockResolvedValue([
    { id: 'todo', name: 'To do', category: 'unstarted', archivedAt: null },
    { id: 'closed', name: 'Closed', category: 'completed', archivedAt: null },
    { id: 'retired', name: 'Retired', category: 'canceled', archivedAt: 1n },
  ])
})

describe('stale Issue policies are explicitly opted in', () => {
  it('defaults off and refuses guest access and an invalid destination', async () => {
    const result = await request(app).get('/t/team').expect(200)
    expect(result.body.data).toMatchObject({ policy: null, revision: 0 })
    mocks.memberType = 'guest'
    await request(app).get('/t/team').expect(403)
    mocks.memberType = 'member'
    await request(app)
      .post('/t/team/preview')
      .send({ ...policy, destinationStateId: 'retired' })
      .expect(400)
    expect(mocks.preview).not.toHaveBeenCalled()
  })
  it('can preview without writing, and will not enable when the preview changed', async () => {
    await request(app).post('/t/team/preview').send(policy).expect(200)
    expect(mocks.save).not.toHaveBeenCalled()
    await request(app)
      .put('/t/team')
      .send({ policy, expectedRevision: 0, previewCount: 1 })
      .expect(409)
    expect(mocks.save).not.toHaveBeenCalled()
    await request(app)
      .put('/t/team')
      .send({ policy, expectedRevision: 0, previewCount: 2 })
      .expect(200)
    expect(mocks.save).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', teamId: 'team' },
      policy,
      0,
      expect.any(Number)
    )
  })
  it('turns off without a preview, but preserves a newer administrator edit', async () => {
    mocks.save.mockResolvedValue(null)
    await request(app)
      .put('/t/team')
      .send({ policy: null, expectedRevision: 1, previewCount: null })
      .expect(409)
    expect(mocks.preview).not.toHaveBeenCalled()
  })
})
