import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const mock = vi.hoisted(() => ({ actor: vi.fn(), close: vi.fn() }))
vi.mock('../../software/project-access.js', async (original) => ({
  ...(await original<typeof import('../../software/project-access.js')>()),
  resolveProjectActor: mock.actor,
}))
vi.mock('../delivery.run-auto-close.js', async (original) => ({
  ...(await original<typeof import('../delivery.run-auto-close.js')>()),
  closeFinishedRuns: mock.close,
}))
import { closeFinishedRuns } from '../delivery.controller.js'

const app = express()
app.use(express.json())
app.post('/:organizationId/close-finished', closeFinishedRuns)
app.use(errorHandler)
const call = () => request(app).post('/organization/close-finished').send({})

const admin = {
  kind: 'person',
  userId: 'user',
  isAdmin: true,
  memberType: 'member',
}

beforeEach(() => {
  vi.resetAllMocks()
  mock.close.mockResolvedValue({
    data: { runs: [], nextCursor: null },
    error: null,
  })
})

describe('closing finished Runs in bulk', () => {
  it.each([
    ['an organization admin', admin],
    [
      'an agent launched by an admin',
      { kind: 'agent', delegatedProjectId: null, launcher: admin },
    ],
    ['a service credential that names nobody', { kind: 'service' }],
  ])('is open to %s', async (_name, actor) => {
    mock.actor.mockResolvedValue(actor)

    expect((await call()).status).toBe(200)
    expect(mock.close).toHaveBeenCalledOnce()
  })

  it.each([
    ['a member', { ...admin, isAdmin: false }],
    ['a guest marked as admin', { ...admin, memberType: 'guest' }],
    ['a refused admin', { ...admin, denied: true }],
    [
      'an agent limited to one project',
      { kind: 'agent', delegatedProjectId: 'project', launcher: admin },
    ],
    [
      'a service limited to some projects',
      { kind: 'service', readableProjectIds: ['project'] },
    ],
  ])('is refused to %s', async (_name, actor) => {
    mock.actor.mockResolvedValue(actor)

    expect((await call()).status).toBe(403)
    expect(mock.close).not.toHaveBeenCalled()
  })
})
