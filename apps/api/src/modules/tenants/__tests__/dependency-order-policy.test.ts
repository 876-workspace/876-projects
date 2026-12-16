import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const mock = vi.hoisted(() => ({
  find: vi.fn(),
  set: vi.fn(),
  actor: vi.fn(),
  session: vi.fn(),
  agent: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { tenant: { findUnique: mock.find, updateMany: mock.set } },
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionPrincipal: mock.session,
}))
vi.mock('../../../http/person-attestation.js', () => ({
  isAgentRequest: mock.agent,
}))
vi.mock('../../software/project-access.js', () => ({
  resolveProjectActor: mock.actor,
}))
import * as policy from '../dependency-order-policy.js'

const app = express()
app.use(express.json())
app.get('/:organizationId/dependency-order-policy', policy.retrieve)
app.put('/:organizationId/dependency-order-policy', policy.update)
app.use(errorHandler)
const url = '/organization/dependency-order-policy'

beforeEach(() => {
  vi.resetAllMocks()
  mock.find.mockResolvedValue({ dependencyOrderPolicy: 'warn' })
  mock.set.mockResolvedValue({ count: 1 })
  mock.actor.mockResolvedValue({
    kind: 'person',
    userId: 'user',
    isAdmin: true,
  })
  mock.session.mockReturnValue({
    organizationId: 'organization',
    userId: 'user',
    permissions: ['settings.edit'],
  })
})

describe('Organization dependency order policy', () => {
  it('reads the stored policy for an organization admin', async () => {
    const res = await request(app).get(url)
    expect(res.body.data).toEqual({ policy: 'warn' })
  })

  it('saves block for an organization admin', async () => {
    const res = await request(app).put(url).send({ policy: 'block' })
    expect(res.body.data).toEqual({ policy: 'block' })
    expect(mock.set).toHaveBeenCalledExactlyOnceWith({
      where: { organizationId: 'organization' },
      data: { dependencyOrderPolicy: 'block' },
    })
  })

  it('refuses unknown values, extra fields, non-admins, agents and other organizations', async () => {
    expect((await request(app).put(url).send({ policy: 'off' })).status).toBe(
      400
    )
    expect(
      (await request(app).put(url).send({ policy: 'block', userId: 'x' }))
        .status
    ).toBe(400)
    mock.actor.mockResolvedValueOnce({
      kind: 'person',
      userId: 'user',
      isAdmin: false,
    })
    expect((await request(app).put(url).send({ policy: 'block' })).status).toBe(
      403
    )
    mock.agent.mockReturnValueOnce(true)
    expect((await request(app).get(url)).status).toBe(403)
    expect(
      (
        await request(app)
          .put('/other/dependency-order-policy')
          .send({ policy: 'block' })
      ).status
    ).toBe(403)
    expect(mock.set).not.toHaveBeenCalled()
  })

  it('reports a missing organization', async () => {
    mock.find.mockResolvedValueOnce(null)
    expect((await request(app).get(url)).status).toBe(404)
    mock.set.mockResolvedValueOnce({ count: 0 })
    expect((await request(app).put(url).send({ policy: 'warn' })).status).toBe(
      404
    )
  })
})
