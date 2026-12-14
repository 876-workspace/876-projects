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
  workItems: vi.fn(),
  time: vi.fn(),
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
  getRequestProjectAccessScope: () => ({ unrestricted: false }),
  actorFromRequest: () => ({ kind: 'person' }),
}))
vi.mock('../../exports/exports.service.js', () => ({
  buildWorkItemsCsv: mock.workItems,
  buildTimeEntriesCsv: mock.time,
}))
import {
  exportTimeEntries,
  exportWorkItems,
} from '../../exports/exports.controller.js'
import * as policy from '../export-policy.js'

const app = express()
app.use(express.json())
app.get('/:organizationId/export-policy', policy.retrieve)
app.get('/:organizationId/export-policy/check', policy.canExport)
app.put('/:organizationId/export-policy', policy.update)
app.get('/:organizationId/exports/work-items.csv', exportWorkItems)
app.get('/:organizationId/exports/time-entries.csv', exportTimeEntries)
app.get('/:organizationId/integration.csv', async (req, res) => {
  if (
    await policy.requireWorkspaceExport(
      req,
      res,
      req.params.organizationId!,
      true
    )
  )
    res.status(200).send('integration csv')
})
app.use(errorHandler)
const base = '/organization'

beforeEach(() => {
  vi.resetAllMocks()
  mock.find.mockResolvedValue({ exportPolicy: 'existing-access' })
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
  mock.workItems.mockResolvedValue({ csv: 'work items', count: 1 })
  mock.time.mockResolvedValue({ csv: 'time entries', count: 1 })
})

describe('Workspace data export policy ceiling', () => {
  it('keeps resource-scoped downloads and explicitly allowed integration clients working by default', async () => {
    expect(
      (await request(app).get(`${base}/exports/work-items.csv`)).text
    ).toBe('work items')
    expect(
      (await request(app).get(`${base}/exports/time-entries.csv`)).headers[
        'cache-control'
      ]
    ).toBe('private, no-store')
    expect((await request(app).get(`${base}/integration.csv`)).status).toBe(200)
    expect(mock.workItems).toHaveBeenCalledWith(
      'organization',
      {},
      expect.objectContaining({
        scope: { unrestricted: false },
      })
    )
  })
  it('blocks everyone before querying the exported records in disabled mode', async () => {
    mock.find.mockResolvedValue({ exportPolicy: 'disabled' })
    expect(
      (await request(app).get(`${base}/exports/work-items.csv`)).status
    ).toBe(403)
    expect(
      (await request(app).get(`${base}/exports/time-entries.csv`)).body.error
        .code
    ).toBe('projects/export-policy-blocked')
    expect((await request(app).get(`${base}/integration.csv`)).status).toBe(403)
    expect(mock.workItems).not.toHaveBeenCalled()
    expect(mock.time).not.toHaveBeenCalled()
  })
  it('in admin-only mode rejects unattested service, agent, regular user and integration callers', async () => {
    mock.find.mockResolvedValue({ exportPolicy: 'admins-only' })
    const url = `${base}/exports/work-items.csv`
    mock.session.mockReturnValueOnce(null)
    expect(
      (await request(app).get(url).set('x-actor-user-id', 'user')).status
    ).toBe(403)
    mock.agent.mockReturnValueOnce(true)
    expect((await request(app).get(url)).status).toBe(403)
    mock.actor.mockResolvedValueOnce({
      kind: 'person',
      userId: 'user',
      isAdmin: false,
    })
    expect((await request(app).get(url)).status).toBe(403)
    expect((await request(app).get(`${base}/integration.csv`)).status).toBe(403)
    expect((await request(app).get(url)).status).toBe(200)
    expect(mock.workItems).toHaveBeenCalledOnce()
  })
  it('never accepts a body actor/organization or edit permission without org admin', async () => {
    const url = `${base}/export-policy`
    expect(
      (
        await request(app)
          .put(url)
          .send({ policy: 'disabled', userId: 'other' })
      ).status
    ).toBe(400)
    mock.actor.mockResolvedValueOnce({
      kind: 'person',
      userId: 'user',
      isAdmin: false,
    })
    expect(
      (await request(app).put(url).send({ policy: 'disabled' })).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .put('/other/export-policy')
          .send({ policy: 'disabled' })
      ).status
    ).toBe(403)
    expect(
      (await request(app).put(url).send({ policy: 'disabled' })).body.data
    ).toEqual({ policy: 'disabled' })
    expect(mock.set).toHaveBeenCalledExactlyOnceWith({
      where: { organizationId: 'organization' },
      data: { exportPolicy: 'disabled' },
    })
  })
  it('requires a matching signed browser session before a Time-service precheck', async () => {
    expect(
      (await request(app).get(`${base}/export-policy/check`)).body.data
    ).toEqual({ allowed: true })
    expect(
      (await request(app).get('/foreign/export-policy/check')).status
    ).toBe(403)
    mock.find.mockResolvedValueOnce({ exportPolicy: 'unrecognized' })
    expect((await request(app).get(`${base}/export-policy/check`)).status).toBe(
      403
    )
  })
})
