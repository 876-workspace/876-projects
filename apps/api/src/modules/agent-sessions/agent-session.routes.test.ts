import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'
import { getError } from '../../http/errors.js'
import * as team from '../../platform/team-identity.js'
import * as membership from '../../platform/workspace-membership.js'
import * as deliveryEvents from '../delivery/delivery.event-write.js'
import * as machines from '../delivery/delivery.machine-service.js'
import * as tenants from '../tenants/index.js'
import * as sessions from './agent-session.repository.js'
import * as deliveryRepository from '../delivery/delivery.run-creator-service.js'

const service = vi.hoisted(() => ({
  start: vi.fn(),
  list: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  end: vi.fn(),
  keepPerson: vi.fn(),
  moveBucketSessionToIssue: vi.fn(),
}))
const issueClaims = vi.hoisted(() => ({
  claimLocation: vi.fn(),
  claimOrCreate: vi.fn(),
}))

vi.mock('./agent-session.service.js', () => service)
vi.mock('../issue-claims/issue-claim.api.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../issue-claims/issue-claim.api.js')>()
  return {
    ...actual,
    claimLocation: issueClaims.claimLocation,
    claimOrCreate: issueClaims.claimOrCreate,
  }
})
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../software/project-access.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../software/project-access.js')>()
  return {
    ...actual,
    attachOrganizationProjectScope:
      () => (_req: unknown, _res: unknown, next: () => void) =>
        next(),
    requireProjectAccessVia:
      () => (_req: unknown, _res: unknown, next: () => void) =>
        next(),
  }
})

import * as controller from './agent-session.controller.js'
import { createAgentSessionRouter } from './agent-session.routes.js'

function createApp(locals: Record<string, unknown> = {}) {
  const app = express()
  app.use(express.json(), (_req, res, next) => {
    Object.assign(res.locals, locals)
    next()
  })
  app.use('/v1/organizations/:organizationId', createAgentSessionRouter())
  app.use(errorHandler)
  return app
}

const basePath = '/v1/organizations/org/delivery/agent-sessions'

/** A session as the ownership lookup reads it. */
const line = (
  id: string,
  facts: {
    parent?: string
    claim?: string
    machine?: { id: string; ownerUserId: string; visibility: string }
  } = {}
) => ({
  id,
  parentExecutionId: facts.parent ?? null,
  runId: 'imprun_1',
  assignedIssueId: null,
  run: { projectId: 'prj_1', issueId: 'iss_1' },
  runtimeBinding: facts.machine
    ? { account: null, machine: facts.machine }
    : null,
  issueClaims: facts.claim
    ? [{ ownerUserId: facts.claim, ownerName: 'Ada', accountLabel: null }]
    : [],
})

const records = {
  sessionLine: vi.fn(),
  isWorkspaceAdmin: vi.fn(async () => false as boolean | null),
  recordDeliveryEvent: vi.fn(),
}

beforeEach(() => {
  vi.clearAllMocks()
  records.sessionLine.mockResolvedValue([line('agex_worker')])
  vi.spyOn(tenants, 'resolveTenant').mockResolvedValue({
    id: 'ten_1',
  } as never)
  vi.spyOn(sessions, 'sessionLine').mockImplementation(records.sessionLine)
  vi.spyOn(sessions, 'machinesSentTo').mockResolvedValue([])
  vi.spyOn(sessions, 'assignedIssuesElsewhere').mockResolvedValue([])
  vi.spyOn(membership, 'isWorkspaceAdmin').mockImplementation(
    records.isWorkspaceAdmin
  )
  vi.spyOn(deliveryEvents, 'recordDeliveryEvent').mockImplementation(
    records.recordDeliveryEvent
  )
  vi.spyOn(machines, 'isMachineToken').mockImplementation(
    async (_tenantId, machineId, token) =>
      machineId === 'mach_shared' && token === 'mach-secret'
  )
})
afterEach(() => vi.restoreAllMocks())

describe('agent session Run creator', () => {
  const delegated = { projectsDelegation: { executionId: 'agex_worker' } }
  const sessionResult = { data: { id: 'agex_worker' }, error: null }

  it('passes the delegated Run creator to start while preserving the claim actor', async () => {
    vi.spyOn(deliveryRepository, 'findExecutionPerson').mockResolvedValueOnce({
      personUserId: 'usr_launcher',
      runCreatorUserId: null,
    })
    service.start.mockResolvedValueOnce({
      data: { session: sessionResult.data },
      error: null,
    })
    const body = { title: 'Build API', projectKey: 'PRJ' }

    const result = await request(createApp(delegated)).post(basePath).send(body)

    expect(result.status).toBe(201)
    expect(service.start).toHaveBeenCalledWith(
      'org',
      body,
      null,
      expect.any(Function),
      'usr_launcher',
      expect.any(Function),
      {
        verifiedUserId: null,
        privateMachineOwnerUserId: null,
        statedUserId: null,
      }
    )
  })

  it('passes the delegated Run creator when a task update names an Issue', async () => {
    vi.spyOn(deliveryRepository, 'findExecutionPerson').mockResolvedValueOnce({
      personUserId: 'usr_launcher',
      runCreatorUserId: null,
    })
    service.update.mockResolvedValueOnce(sessionResult)
    const body = {
      tasks: [{ title: 'Build API', issueId: 'PROJ-303', status: 'pending' }],
    }

    const result = await request(createApp(delegated))
      .post(`${basePath}/agex_worker/update`)
      .send(body)

    expect(result.status).toBe(200)
    expect(service.update).toHaveBeenCalledWith(
      'org',
      'agex_worker',
      { tasks: [expect.objectContaining(body.tasks[0])] },
      { createdByUserId: 'usr_launcher' },
      expect.anything()
    )
  })
})

describe('the person a start states', () => {
  const firstParty = { projectsAuth: { userId: null, role: 'service' } }
  const member = (userId: string, facts: Record<string, unknown> = {}) => ({
    userId,
    membershipId: `mem_${userId}`,
    organizationRole: 'member',
    status: 'active' as const,
    memberType: 'member' as const,
    projectsAccess: true,
    permissions: [],
    ...facts,
  })
  /** The person the start is given, for a request that names `usr_ada`. */
  const statedTo = async (locals: Record<string, unknown>) => {
    service.start.mockResolvedValueOnce({
      data: { session: { id: 'agex_1' } },
      error: null,
    })
    const result = await request(createApp(locals))
      .post(basePath)
      .set('x-actor-user-id', 'usr_ada')
      .send({ title: 'Chat', projectKey: 'PRJ' })
    expect(result.status).toBe(201)
    return service.start.mock.calls[0]![6].statedUserId as string | null
  }

  it.each([
    ['an active member with access', [member('usr_ada')], 'usr_ada'],
    ['somebody who is not a member', [member('usr_bob')], null],
    ['an inactive member', [member('usr_ada', { status: 'inactive' })], null],
    [
      'a member without access to Projects',
      [member('usr_ada', { projectsAccess: false })],
      null,
    ],
  ])('takes %s from a first-party service', async (_case, people, person) => {
    vi.spyOn(team, 'loadCoreTeamPeople').mockResolvedValue(people)

    expect(await statedTo(firstParty)).toBe(person)
  })

  it('names nobody, and still starts, when Core does not answer', async () => {
    vi.spyOn(team, 'loadCoreTeamPeople').mockRejectedValue(new Error('down'))

    expect(await statedTo(firstParty)).toBeNull()
  })

  it.each([
    [
      'a delegated worker',
      {
        projectsDelegation: { executionId: 'agex_worker' },
        projectsAuth: { userId: null, role: 'worker' },
      },
    ],
    [
      'an operator that only reads',
      { projectsAuth: { userId: null, role: 'operator-read' } },
    ],
  ])('ignores the header of %s', async (_case, locals) => {
    vi.spyOn(team, 'loadCoreTeamPeople').mockResolvedValue([member('usr_ada')])
    vi.spyOn(deliveryRepository, 'findExecutionPerson').mockResolvedValueOnce(
      null
    )

    expect(await statedTo(locals)).toBeNull()
  })

  it('keeps the person after an accepted update, not after a refused one', async () => {
    const update = () =>
      request(createApp(firstParty))
        .post(`${basePath}/agex_worker/update`)
        .send({ note: 'Working' })
    service.update.mockResolvedValueOnce({
      data: null,
      error: getError('agent-sessions/ended'),
    })
    await update()
    expect(service.keepPerson).not.toHaveBeenCalled()

    service.update.mockResolvedValueOnce({
      data: { id: 'agex_worker' },
      error: null,
    })
    await update()
    expect(service.keepPerson).toHaveBeenCalledWith(
      'org',
      'agex_worker',
      expect.any(Function)
    )
  })
})

describe('agent session HTTP 4xx field reporting', () => {
  it('names the failing field and reason for invalid update payloads (Zod validation)', async () => {
    const app = createApp()

    const badStage = await request(app)
      .post(`${basePath}/sess_1/update`)
      .send({ stage: 'bogus_stage' })
    expect(badStage.status).toBe(400)
    expect(badStage.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'stage',
    })
    expect(badStage.body.error.message).toContain('stage')
    expect(badStage.body.error.message).not.toBe(
      'The request could not be processed.'
    )

    const badTaskStatus = await request(app)
      .post(`${basePath}/sess_1/update`)
      .send({
        tasks: [{ title: 'Do work', status: 'invalid-status' }],
      })
    expect(badTaskStatus.status).toBe(400)
    expect(badTaskStatus.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.0.status',
    })
    expect(badTaskStatus.body.error.message).toContain('tasks.0.status')

    const emptyTitle = await request(app)
      .post(`${basePath}/sess_1/update`)
      .send({ title: '   ' })
    expect(emptyTitle.status).toBe(400)
    expect(emptyTitle.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'title',
    })
    expect(emptyTitle.body.error.message).toContain('title')
    expect(emptyTitle.body.error.message).not.toBe(
      'The request could not be processed.'
    )
    expect(emptyTitle.body.error.description).toEqual(expect.any(String))

    const unknownField = await request(app)
      .post(`${basePath}/sess_1/update`)
      .send({ extraUnknownKey: 'nope' })
    expect(unknownField.status).toBe(400)
    expect(unknownField.body.error.code).toBe('projects/invalid-request')
    expect(unknownField.body.error.message).not.toBe(
      'The request could not be processed.'
    )

    expect(service.update).not.toHaveBeenCalled()
  })

  it('preserves failing param and descriptive reason for service-level update errors', async () => {
    service.update.mockResolvedValueOnce({
      data: null,
      error: getError('projects/invalid-request', {
        param: 'tasks.workerExecutionIds',
        description: 'worker_9 is not a direct child of this session.',
      }),
    })

    const response = await request(createApp())
      .post(`${basePath}/sess_1/update`)
      .send({
        tasks: [
          {
            title: 'Coordinate work',
            status: 'in_progress',
            workerExecutionIds: ['worker_9'],
          },
        ],
      })

    expect(response.status).toBe(400)
    expect(response.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.workerExecutionIds',
      description: 'worker_9 is not a direct child of this session.',
    })
    expect(response.body.error.message).toContain('tasks.workerExecutionIds')
    expect(response.body.error.message).toContain('direct child')
  })

  it('names failing params for invalid start, list, and end inputs', async () => {
    const app = createApp()

    const badStart = await request(app)
      .post(basePath)
      .send({ title: '   ', projectKey: 'PRJ' })
    expect(badStart.status).toBe(400)
    expect(badStart.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'title',
    })

    const badList = await request(app).get(`${basePath}?limit=0`)
    expect(badList.status).toBe(400)
    expect(badList.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'limit',
    })

    const badState = await request(app).get(`${basePath}?state=bogus`)
    expect(badState.status).toBe(400)
    expect(badState.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'state',
    })

    const badEnd = await request(app)
      .post(`${basePath}/sess_1/end`)
      .send({ outcome: 'unknown', summary: 'done' })
    expect(badEnd.status).toBe(400)
    expect(badEnd.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'outcome',
    })

    expect(service.start).not.toHaveBeenCalled()
    expect(service.list).not.toHaveBeenCalled()
    expect(service.end).not.toHaveBeenCalled()
  })
})

// Regression: PROJ-1551, every member of a Project could end each session in it.
describe('who may change a session', () => {
  const shared = {
    id: 'mach_shared',
    ownerUserId: 'usr_host',
    visibility: 'organization',
  }
  const adas = [line('agex_1', { claim: 'usr_ada' })]
  const service876 = { projectsAuth: { userId: null, role: 'service' } }
  const end = (
    locals: Record<string, unknown>,
    headers: Record<string, string> = {}
  ) =>
    request(createApp(locals))
      .post(`${basePath}/agex_1/end`)
      .set(headers)
      .send({ outcome: 'completed', summary: 'Done' })
  const person = (userId: string) => ({
    session: { userId, organizationId: 'org', permissions: [], modules: [] },
  })

  beforeEach(() => {
    records.sessionLine.mockResolvedValue(adas)
    records.isWorkspaceAdmin.mockResolvedValue(false)
    service.end.mockResolvedValue({ data: { id: 'agex_1' }, error: null })
  })

  it.each([
    ['its owner', adas, person('usr_ada'), {}],
    [
      'the owner of its orchestrator',
      [
        line('agex_1', { parent: 'agex_root' }),
        line('agex_root', { claim: 'usr_ada' }),
      ],
      person('usr_ada'),
      {},
    ],
    [
      'the person on whose private machine it runs',
      [
        line('agex_1', {
          parent: 'agex_root',
          machine: {
            id: 'mach_bob',
            ownerUserId: 'usr_bob',
            visibility: 'private',
          },
        }),
        line('agex_root', { claim: 'usr_ada' }),
      ],
      person('usr_bob'),
      {},
    ],
    [
      'the machine that runs it, by its token',
      [line('agex_1', { claim: 'usr_ada', machine: shared })],
      { projectsAuth: { userId: 'usr_host', role: 'service' } },
      { 'x-876-machine-token': 'mach-secret' },
    ],
    [
      'an agent without a person that names its own session',
      adas,
      service876,
      { 'x-issue-actor-type': 'agent', 'x-876-agent-session': 'agex_1' },
    ],
    [
      'an agent without a person, when nothing records an owner',
      [line('agex_1')],
      service876,
      { 'x-issue-actor-type': 'agent' },
    ],
    [
      'its orchestrator',
      [line('agex_1', { parent: 'agex_root', claim: 'usr_ada' })],
      { projectsDelegation: { executionId: 'agex_root' } },
      {},
    ],
    ['a service key that names nobody', adas, service876, {}],
    [
      'any member, when nothing records an owner',
      [line('agex_1')],
      person('usr_bob'),
      {},
    ],
  ])('lets %s end it', async (_who, rows, locals, headers) => {
    records.sessionLine.mockResolvedValue(rows)
    const response = await end(locals, headers)
    expect(response.status).toBe(200)
    expect(records.recordDeliveryEvent).not.toHaveBeenCalled()
  })

  it.each([
    ['another member', adas, person('usr_bob'), {}],
    [
      'another member whose tool credits this session',
      adas,
      service876,
      { 'x-actor-user-id': 'usr_bob', 'x-876-agent-session': 'agex_1' },
    ],
    [
      'a signed person who names the owner',
      adas,
      { projectsAuth: { userId: 'usr_bob', role: 'service' } },
      { 'x-actor-user-id': 'usr_ada' },
    ],
    [
      'the owner of a shared machine without its token',
      [line('agex_1', { claim: 'usr_ada', machine: shared })],
      person('usr_host'),
      {},
    ],
    [
      'an agent that names no person and no session',
      adas,
      service876,
      { 'x-issue-actor-type': 'agent', 'x-issue-actor-id': 'mcp-client' },
    ],
    [
      'the worker of another session',
      adas,
      { projectsDelegation: { executionId: 'agex_other' } },
      {},
    ],
  ])('refuses %s and changes nothing', async (_who, rows, locals, headers) => {
    records.sessionLine.mockResolvedValue(rows)
    const response = await end(locals, headers)
    expect(response.status).toBe(403)
    expect(response.body.error).toMatchObject({
      code: 'agent-sessions/not-yours',
      message: expect.stringContaining('belongs to Ada'),
    })
    expect(service.end).not.toHaveBeenCalled()
  })

  it('records what an administrator ends', async () => {
    records.isWorkspaceAdmin.mockResolvedValue(true)
    expect((await end(person('usr_admin'))).status).toBe(200)
    expect(records.recordDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        eventType: 'execution.changed-by-admin',
        subjectId: 'agex_1',
        actorUserId: 'usr_admin',
      })
    )
  })

  it('records nothing when the end of an administrator fails', async () => {
    records.isWorkspaceAdmin.mockResolvedValue(true)
    service.end.mockResolvedValue({
      data: null,
      error: getError('agent-sessions/ended'),
    })
    expect((await end(person('usr_admin'))).status).toBe(409)
    expect(records.recordDeliveryEvent).not.toHaveBeenCalled()
  })

  it('asks to try again when it cannot read who is an administrator', async () => {
    records.isWorkspaceAdmin.mockResolvedValue(null)
    const response = await end(person('usr_bob'))
    expect(response.status).toBe(503)
    expect(service.end).not.toHaveBeenCalled()
  })

  it('takes where a claim is from the owner of the machine sent the start', async () => {
    issueClaims.claimLocation.mockResolvedValue({
      data: { claims: 1 },
      error: null,
    })
    const locate = (userId: string) =>
      request(createApp(person(userId)))
        .post(`${basePath}/agex_1/claim-location`)
        .send({ repository: '876-workspace/876-projects' })
    expect((await locate('usr_host')).status).toBe(403)
    expect(issueClaims.claimLocation).not.toHaveBeenCalled()

    vi.mocked(sessions.machinesSentTo).mockResolvedValue([shared])
    expect((await locate('usr_host')).status).toBe(200)
  })

  it('checks the session that claims an Issue', async () => {
    const response = await request(createApp(person('usr_bob')))
      .post('/v1/organizations/org/delivery/issue-claims/claim-or-create')
      .send({ sessionId: 'agex_1' })
    expect(response.status).toBe(403)
    expect(issueClaims.claimOrCreate).not.toHaveBeenCalled()
  })
})

describe('re-parent owner check (PROJ-210)', () => {
  it('refuses parentId from a delegated worker credential', async () => {
    let status = 0
    let body: { error?: { code?: string } } = {}
    const res = {
      locals: { projectsDelegation: { executionId: 'agex_worker' } },
      status(code: number) {
        status = code
        return this
      },
      json(payload: typeof body) {
        body = payload
        return this
      },
    }
    await controller.update(
      {
        params: { organizationId: 'org', sessionId: 'agex_worker' },
        body: { parentId: 'agex_other' },
      } as never,
      res as never
    )
    expect(status).toBe(403)
    expect(body.error?.code).toBe('agent-sessions/reparent-forbidden')
    expect(service.update).not.toHaveBeenCalled()
  })

  it("passes parentId to the service for the person's own credentials", async () => {
    service.update.mockResolvedValue({
      data: { id: 'agex_worker' },
      error: null,
    })
    const response = await request(createApp())
      .post(`${basePath}/agex_worker/update`)
      .send({ parentId: 'agex_orchestrator' })
    expect(response.status).toBe(200)
    // The parent can be on another project, so the service gets the access check.
    expect(service.update).toHaveBeenCalledWith(
      'org',
      'agex_worker',
      { parentId: 'agex_orchestrator' },
      expect.objectContaining({
        canWriteProject: expect.any(Function),
        askSession: expect.any(Function),
      }),
      undefined
    )
  })
})

describe('moving a session to the top level', () => {
  it('refuses a delegated worker credential', async () => {
    let status = 0
    const res = {
      locals: { projectsDelegation: { executionId: 'agex_worker' } },
      status(code: number) {
        status = code
        return this
      },
      json() {
        return this
      },
    }
    await controller.update(
      {
        params: { organizationId: 'org', sessionId: 'agex_worker' },
        body: { parentId: null },
      } as never,
      res as never
    )
    expect(status).toBe(403)
    expect(service.update).not.toHaveBeenCalled()
  })

  it("passes a null parent for the person's own credentials", async () => {
    service.update.mockResolvedValue({
      data: { id: 'agex_worker' },
      error: null,
    })
    const response = await request(createApp())
      .post(`${basePath}/agex_worker/update`)
      .send({ parentId: null })
    expect(response.status).toBe(200)
    expect(service.update).toHaveBeenCalledWith(
      'org',
      'agex_worker',
      { parentId: null },
      undefined,
      undefined
    )
  })
})

describe('rebind placement owner check (PROJ-243)', () => {
  it('refuses issueKey or project placement from a delegated worker credential', async () => {
    let status = 0
    let body: { error?: { code?: string; param?: string } } = {}
    const res = {
      locals: { projectsDelegation: { executionId: 'agex_worker' } },
      status(code: number) {
        status = code
        return this
      },
      json(payload: typeof body) {
        body = payload
        return this
      },
    }
    await controller.update(
      {
        params: { organizationId: 'org', sessionId: 'agex_worker' },
        body: { issueKey: 'PROJ-243' },
      } as never,
      res as never
    )
    expect(status).toBe(403)
    expect(body.error?.code).toBe('projects/forbidden')
    expect(body.error?.param).toBe('issueKey')
    expect(service.update).not.toHaveBeenCalled()
  })

  it("passes issueKey with project write-check options for the person's own credentials", async () => {
    service.update.mockResolvedValue({
      data: { id: 'agex_bucket', runId: 'run_243', issueKey: 'PROJ-243' },
      error: null,
    })
    const response = await request(createApp())
      .post(`${basePath}/agex_bucket/update`)
      .send({ issueKey: 'PROJ-243', title: 'Fix PROJ-243' })
    expect(response.status).toBe(200)
    expect(service.update).toHaveBeenCalledWith(
      'org',
      'agex_bucket',
      { issueKey: 'PROJ-243', title: 'Fix PROJ-243' },
      expect.objectContaining({
        canWriteProject: expect.any(Function),
      }),
      undefined
    )
  })
})

describe('claimOrCreateIssue controller finding validation and bucket binding', () => {
  const validPayload = {
    sessionId: 'agex_1',
    projectKey: 'PROJ',
    fingerprint: 'df1:0123456789ab',
    normalized: 'org/repo | apps/api | ts2345 | tsc',
    title: 'TS2345 in apps/api',
    finding: 'owned_defect',
    evidence: 'tsc failed on owned handler',
  }

  function mockRes() {
    const state: { status: number; body: Record<string, unknown> } = {
      status: 0,
      body: {},
    }
    const res = {
      locals: {},
      status(code: number) {
        state.status = code
        return this
      },
      json(payload: Record<string, unknown>) {
        state.body = payload
        return this
      },
    }
    return { res, state }
  }

  it.each([
    ['missing finding', { ...validPayload, finding: undefined }],
    [
      'hyphenated alias owned-defect',
      { ...validPayload, finding: 'owned-defect' },
    ],
    ['unknown finding kind', { ...validPayload, finding: 'bug' }],
  ])('rejects %s with HTTP 400 naming finding', async (_label, body) => {
    const payload = { ...body }
    if (payload.finding === undefined) delete payload.finding
    const { res, state } = mockRes()
    await controller.claimOrCreateIssue(
      { params: { organizationId: 'org' }, body: payload } as never,
      res as never
    )
    expect(state.status).toBe(400)
    expect(state.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'finding',
    })
    expect(issueClaims.claimOrCreate).not.toHaveBeenCalled()
    expect(service.moveBucketSessionToIssue).not.toHaveBeenCalled()
  })

  it('does not call moveBucketSessionToIssue when outcome is not_recorded', async () => {
    const line =
      'No Issue created: an operational failure is not a product defect. Record it in your Execution Report or as a blocker on your Run, and continue your work.'
    issueClaims.claimOrCreate.mockResolvedValueOnce({
      data: { outcome: 'not_recorded', issue: null, claimId: null, line },
      error: null,
    })
    const { res, state } = mockRes()
    await controller.claimOrCreateIssue(
      {
        params: { organizationId: 'org' },
        body: { ...validPayload, finding: 'operational' },
      } as never,
      res as never
    )
    expect(state.status).toBe(200)
    expect(state.body).toEqual({
      data: { outcome: 'not_recorded', issue: null, claimId: null, line },
      error: null,
    })
    expect(service.moveBucketSessionToIssue).not.toHaveBeenCalled()
  })

  it.each(['created', 'claimed'] as const)(
    'calls moveBucketSessionToIssue when outcome is %s',
    async (outcome) => {
      issueClaims.claimOrCreate.mockResolvedValueOnce({
        data: {
          outcome,
          issue: { id: 'iss_1', identifier: 'PROJ-12' },
          claimId: 'iclm_1',
          line: `${outcome === 'created' ? 'created and claimed' : 'claimed'} PROJ-12`,
        },
        error: null,
      })
      const { res, state } = mockRes()
      Object.assign(res.locals, {
        projectsDelegation: { executionId: 'agex_1' },
      })
      vi.spyOn(deliveryRepository, 'findExecutionPerson').mockResolvedValueOnce(
        {
          personUserId: 'usr_launcher',
          runCreatorUserId: null,
        }
      )
      await controller.claimOrCreateIssue(
        { params: { organizationId: 'org' }, body: validPayload } as never,
        res as never
      )
      expect(state.status).toBe(200)
      expect(issueClaims.claimOrCreate).toHaveBeenCalledWith(
        'org',
        { ...validPayload, scope: [] },
        null
      )
      expect(service.moveBucketSessionToIssue).toHaveBeenCalledWith(
        'org',
        'agex_1',
        'PROJ-12',
        null,
        'usr_launcher'
      )
    }
  )
})
