import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { getError } from '../../../http/errors.js'
import * as controller from '../issue-template-schedule.controller.js'

const mock = vi.hoisted(() => ({
  session: vi.fn(),
  actor: vi.fn(),
  scope: vi.fn(),
  add: vi.fn(),
  list: vi.fn(),
  pause: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionPrincipal: mock.session,
}))
vi.mock('../../software/project-access.js', () => ({
  resolveProjectActor: mock.actor,
  resolveProjectScope: mock.scope,
}))
vi.mock('../issue-template-schedule.service.js', () => ({
  addSchedule: mock.add,
  listSchedules: mock.list,
  pauseSchedule: mock.pause,
  nowSeconds: () => 1700000000,
  validStart: (first: number, now: number) => first > now,
}))

const app = express()
const path = '/:organizationId/:projectId/:templateId/schedules'
app.use(express.json())
app.post(path, controller.create)
app.get(path, controller.list)
app.post(`${path}/:scheduleId/pause`, controller.pause)
app.use(errorHandler)
const url = '/org/project/template/schedules'
const schedule = { title: 'Review', interval: 'daily', firstRunAt: 1700000020 }

beforeEach(() => {
  vi.resetAllMocks()
  mock.session.mockReturnValue({
    userId: 'verified',
    organizationId: 'org',
    permissions: ['issues.create', 'projects.view'],
  })
  mock.actor.mockResolvedValue({ kind: 'person', userId: 'verified' })
  mock.scope.mockResolvedValue({
    scope: { tenantId: 'tenant', projectId: 'canonical' },
    error: null,
  })
  mock.add.mockResolvedValue({ id: 'schedule' })
  mock.list.mockResolvedValue([])
  mock.pause.mockResolvedValue(true)
})

describe('Issue template Schedule API authorization', () => {
  it('does not accept an unattested service user or a foreign organization session', async () => {
    mock.session.mockReturnValueOnce(null)
    expect(
      (
        await request(app)
          .post(url)
          .set('x-actor-user-id', 'forged')
          .send(schedule)
      ).status
    ).toBe(403)
    mock.session.mockReturnValueOnce({
      userId: 'verified',
      organizationId: 'other',
      permissions: ['issues.create'],
    })
    expect((await request(app).post(url).send(schedule)).status).toBe(403)
    expect(mock.add).not.toHaveBeenCalled()
  })
  it('checks write access and rejects an actor in the input even with valid membership', async () => {
    mock.scope.mockResolvedValueOnce({
      scope: null,
      error: getError('projects/project-not-found'),
    })
    expect((await request(app).post(url).send(schedule)).status).toBe(404)
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...schedule, createdByUserId: 'other' })
      ).status
    ).toBe(400)
    expect(mock.add).not.toHaveBeenCalled()
  })
  it('writes and pauses using only the verified user and canonical Project id', async () => {
    expect((await request(app).post(url).send(schedule)).status).toBe(201)
    expect(mock.scope).toHaveBeenCalledWith(
      'org',
      'project',
      { kind: 'person', userId: 'verified' },
      'write'
    )
    expect(mock.add).toHaveBeenCalledWith(
      { tenantId: 'tenant', projectId: 'canonical', templateId: 'template' },
      'verified',
      schedule
    )
    const paused = await request(app).post(`${url}/schedule/pause`)
    expect(paused.body.data).toEqual({ paused: true })
    expect(mock.pause).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'canonical' }),
      'schedule',
      'verified'
    )
  })
  it('lists only verified owner schedules, and only with Project read access', async () => {
    expect((await request(app).get(url)).body.data).toEqual([])
    expect(mock.scope).toHaveBeenCalledWith(
      'org',
      'project',
      { kind: 'person', userId: 'verified' },
      'read'
    )
    expect(mock.list).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'canonical' }),
      'verified'
    )
  })
})
