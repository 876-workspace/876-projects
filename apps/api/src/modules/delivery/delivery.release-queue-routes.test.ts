import express from 'express'
import request from 'supertest'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  change: vi.fn(),
  board: vi.fn(),
  session: vi.fn(),
  actor: vi.fn(),
}))
vi.mock('../../http/session-auth.js', () => ({
  getSessionPrincipal: m.session,
  requireInternalKeyOrSession:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  requireSessionAccess:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))
vi.mock('../software/project-access.js', () => ({
  resolveProjectActor: m.actor,
}))
vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'tenant' } }),
}))
vi.mock('./delivery.release-queue.js', () => ({
  changeReleaseQueue: m.change,
  releaseQueuesForBoard: m.board,
}))

import { createReleaseQueueRouter } from './delivery.release-queue-routes.js'

const base = '/v1/organizations/org/delivery/release-queues'
function app() {
  const server = express()
  server.use(express.json())
  server.use('/v1/organizations/:organizationId', createReleaseQueueRouter())
  return server
}
const payload = { holderExecutionId: 'active-orchestrator' }
beforeEach(() => {
  vi.resetAllMocks()
  m.actor.mockResolvedValue({ userId: 'user', kind: 'person' })
  m.session.mockReturnValue({
    userId: 'user',
    permissions: ['releases.manage'],
  })
  m.change.mockResolvedValue({ data: { released: true }, error: null })
  m.board.mockResolvedValue({ releaseQueues: [], moreReleaseQueues: false })
})

it('rejects plain service writes even when the actor is named in a header', async () => {
  m.session.mockReturnValue(null)
  const response = await request(app())
    .post(`${base}/repo/claim`)
    .set('x-actor-user-id', 'user')
    .send(payload)
  expect(response.status).toBe(403)
  expect(m.change).not.toHaveBeenCalled()
})

it('rejects caller-supplied machine IDs and accepts the verified actor and canonical route repo', async () => {
  expect(
    (
      await request(app())
        .post(`${base}/repo/claim`)
        .send({ ...payload, machineId: 'forged' })
    ).status
  ).toBe(400)
  expect(
    (await request(app()).post(`${base}/repo/claim`).send(payload)).status
  ).toBe(200)
  expect(m.change).toHaveBeenCalledExactlyOnceWith(
    'tenant',
    'repo',
    'user',
    { userId: 'user', kind: 'person' },
    { action: 'claim', input: { ...payload, ttlSeconds: 90 } }
  )
})

it('requires separate production promotion authority to finish a release', async () => {
  const finish = () =>
    request(app())
      .post(`${base}/repo/finish`)
      .send({ ...payload, fencingToken: '2', deploymentId: 'deployment' })
  expect((await finish()).status).toBe(403)
  m.session.mockReturnValue({
    userId: 'user',
    permissions: ['releases.manage', 'deployments.promote'],
  })
  expect((await finish()).status).toBe(200)
  expect(m.change).toHaveBeenCalledTimes(1)
})

it('returns only the safe signed viewer queue projection', async () => {
  const response = await request(app()).get(base)
  expect(response.body).toEqual({
    data: { releaseQueues: [], moreReleaseQueues: false },
    error: null,
  })
  expect(m.board).toHaveBeenCalledExactlyOnceWith('tenant', {
    userId: 'user',
    kind: 'person',
  })
})
