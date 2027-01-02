import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../db/index.js'
import { errorHandler } from '../../../http/error-handler.js'
import { SESSION_KEY } from '../../../http/person-attestation.js'
import {
  getActorUserId,
  resolveRunCreatorUserId,
} from '../../../http/session-auth.js'
import { createRun, importPlan } from '../delivery.controller.js'

const mocks = vi.hoisted(() => ({ createRun: vi.fn(), importPlan: vi.fn() }))
vi.mock('../delivery.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../delivery.service.js')>()),
  createRun: mocks.createRun,
}))
vi.mock('../delivery.plan-import.js', () => ({
  importPlanningFolder: mocks.importPlan,
}))

const organizationId = 'org_delivery'
const delegated = { projectsDelegation: { executionId: 'exec_worker' } }
const prefix = `/organizations/${organizationId}`

function appWithIdentity(locals: Record<string, unknown>) {
  const app = express()
  app.use(express.json(), (_req, res, next) => {
    Object.assign(res.locals, locals)
    next()
  })
  app.get('/organizations/:organizationId/actor', async (req, res) => {
    res.json({
      actorUserId: getActorUserId(req, res),
      createdByUserId: await resolveRunCreatorUserId(req, res),
    })
  })
  app.post('/organizations/:organizationId/issues/:issueRef/runs', createRun)
  app.post(
    '/organizations/:organizationId/projects/:projectId/import',
    importPlan
  )
  app.use(errorHandler)
  return app
}

function mockExecutionCreator(
  createdByUserId: string | null,
  personUserId: string | null = null
) {
  const findFirst = vi.spyOn(prisma.execution, 'findFirst')
  // The format mirrors the selected payload, since Prisma's mock type expects a full Execution.
  findFirst.mockResolvedValue({
    personUserId,
    run: { createdByUserId },
  } as never)
  return findFirst
}

afterEach(() => vi.restoreAllMocks())

describe('Run creator resolution', () => {
  it('uses the verified session user even when delegated identity and actor headers are present', async () => {
    const lookup = mockExecutionCreator('usr_launcher')
    const app = appWithIdentity({
      ...delegated,
      [SESSION_KEY]: { userId: 'usr_session' },
    })
    const result = await request(app)
      .get(`${prefix}/actor`)
      .set('x-actor-user-id', 'usr_header')
    expect(result.body).toEqual({
      actorUserId: 'usr_session',
      createdByUserId: 'usr_session',
    })
    expect(lookup).not.toHaveBeenCalled()
  })

  it.each(['usr_launcher', null])(
    'reads the delegated Execution’s Run creator %s',
    async (creator) => {
      const lookup = mockExecutionCreator(creator)
      const result = await request(appWithIdentity(delegated))
        .get(`${prefix}/actor`)
        .set('x-actor-user-id', 'usr_header')
      expect(result.body).toEqual({
        actorUserId: null,
        createdByUserId: creator,
      })
      expect(lookup).toHaveBeenCalledExactlyOnceWith({
        where: { id: 'exec_worker', tenant: { organizationId } },
        select: {
          personUserId: true,
          run: { select: { createdByUserId: true } },
        },
      })
    }
  )

  it('takes the person of the session of a machine key before a named one', async () => {
    mockExecutionCreator('usr_of_run', 'usr_of_session')
    const result = await request(
      appWithIdentity({ projectsAuth: { role: 'service' } })
    )
      .get(`${prefix}/actor`)
      .set('x-876-agent-session', 'exec_orchestrator')
      .set('x-actor-user-id', 'usr_header')
    expect(result.body.createdByUserId).toBe('usr_of_session')
  })

  it('uses the actor header on a first-party service credential', async () => {
    const lookup = mockExecutionCreator(null)
    const result = await request(
      appWithIdentity({ projectsAuth: { role: 'service' } })
    )
      .get(`${prefix}/actor`)
      .set('x-actor-user-id', 'usr_service_actor')
    expect(result.body).toEqual({
      actorUserId: 'usr_service_actor',
      createdByUserId: 'usr_service_actor',
    })
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('Run creator on delivery requests', () => {
  it('attributes Run creation to the delegated Execution’s Run creator', async () => {
    mockExecutionCreator('usr_launcher')
    mocks.createRun.mockResolvedValueOnce({
      data: { run: { id: 'run_new' }, created: true },
      error: null,
    })
    const result = await request(appWithIdentity(delegated))
      .post(`${prefix}/issues/PROJ-303/runs`)
      .send({ title: 'Run attribution', createdByUserId: 'usr_unrelated' })
    expect(result.status).toBe(201)
    expect(mocks.createRun).toHaveBeenCalledWith(organizationId, 'PROJ-303', {
      title: 'Run attribution',
      createdByUserId: 'usr_launcher',
    })
  })

  it('does not accept a creator override from an unattributed delegated session', async () => {
    mockExecutionCreator(null)
    mocks.createRun.mockResolvedValueOnce({
      data: { run: { id: 'run_unattributed' }, created: true },
      error: null,
    })
    const result = await request(appWithIdentity(delegated))
      .post(`${prefix}/issues/PROJ-303/runs`)
      .send({ title: 'Unattributed', createdByUserId: 'usr_unrelated' })
    expect(result.status).toBe(201)
    expect(mocks.createRun).toHaveBeenCalledWith(organizationId, 'PROJ-303', {
      title: 'Unattributed',
      createdByUserId: null,
    })
  })

  it('passes the Run creator through plan import without identifying a worker as a verified person', async () => {
    mockExecutionCreator('usr_launcher')
    mocks.importPlan.mockResolvedValueOnce({
      data: { runId: 'run_new' },
      error: null,
    })
    const input = {
      folder: 'run-attribution',
      files: [{ path: 'plan.md', content: '# Run attribution' }],
    }
    const result = await request(appWithIdentity(delegated))
      .post(`${prefix}/projects/prj_delivery/import`)
      .send(input)
    expect(result.status).toBe(200)
    expect(mocks.importPlan).toHaveBeenCalledWith(
      organizationId,
      'prj_delivery',
      {
        ...input,
        verifiedPersonId: null,
        createdByUserId: 'usr_launcher',
        canReadIssue: expect.any(Function),
      }
    )
  })
})
