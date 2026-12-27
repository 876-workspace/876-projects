import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

import { errorHandler } from '../error-handler.js'
import { setServiceAuthenticatorForTests } from '../scoped-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { providers, setProvidersForTest } from '../../providers/index.js'

const { verifier, access } = vi.hoisted(() => ({
  verifier: { verifySessionToken: vi.fn() },
  access: { resolveSessionAccess: vi.fn() },
}))

const { moduleState } = vi.hoisted(() => ({
  moduleState: { effectiveModules: vi.fn() },
}))

vi.mock('../../modules/module-state/module-state.service.js', () => moduleState)

const { issuesService, commentsService, calendarService, automationService } =
  vi.hoisted(() => ({
    issuesService: {
      list: vi.fn(),
      create: vi.fn(),
      retrieve: vi.fn(),
      update: vi.fn(),
    },
    commentsService: { create: vi.fn() },
    calendarService: {
      getMyWork: vi.fn(),
      getMyWorkSchedule: vi.fn(),
      startEventListReads: vi.fn(async () => {}),
    },
    automationService: { listNotifications: vi.fn() },
  }))

vi.mock('../../modules/issues/issues.service.js', () => issuesService)
vi.mock('../../modules/comments/comments.service.js', () => commentsService)
vi.mock('../../modules/calendar/calendar.service.js', () => calendarService)
vi.mock(
  '../../modules/automation/automation.service.js',
  () => automationService
)
// Organization scoping looks the tenant up before the handler; none exists here.
vi.mock('../../modules/tenants/tenants.service.js', () => ({
  resolveTenant: vi.fn(async () => null),
}))

const { createIssuesRouter } =
  await import('../../modules/issues/issues.routes.js')
const { createCalendarRouter } =
  await import('../../modules/calendar/calendar.routes.js')
const { createAutomationRouter } =
  await import('../../modules/automation/automation.routes.js')

const INTERNAL_KEY = 'test-internal-key'
const ORG = 'org_1'
const USER = 'usr_session'
const TOKEN = 'mobile-access-token'

function okList(items: unknown[] = []) {
  return { data: { items, hasMore: false, totalCount: null }, error: null }
}

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/issues',
    createIssuesRouter((_req, _res, next) => next())
  )
  app.use('/v1/organizations/:organizationId', createCalendarRouter())
  app.use('/v1/organizations/:organizationId', createAutomationRouter())
  app.use(errorHandler)
  return app
}

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = buildApp()
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return {
      status: response.status,
      json: (await response.json()) as {
        data: unknown
        error: { code: string; message: string } | null
      },
    }
  } finally {
    server.close()
  }
}

function installProviders(
  entitlements: NonNullable<
    Parameters<typeof setProvidersForTest>[0]
  >['entitlements'] = {
    resolveModules: async (_organizationId, verified) => [...(verified ?? [])],
    resolveTeamEntitlements: async () => null,
  }
) {
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: verifier.verifySessionToken,
      resolveSessionAccess: access.resolveSessionAccess,
    },
    entitlements,
  })
}

function sessionHeaders(token: string = TOKEN): Record<string, string> {
  return { authorization: `Bearer ${token}` }
}

function allowSession(
  permissions: string[] = ['issues.view', 'issues.create', 'issues.edit'],
  modules: string[] = ['issues']
) {
  verifier.verifySessionToken.mockResolvedValue({
    userId: USER,
    organizationId: ORG,
    realm: 'enterprise',
  })
  access.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: USER,
      organizationId: ORG,
      appId: 'app_projects',
      modules,
      permissions,
      // Without these, project scoping falls back to the identity directory.
      membershipId: 'mem_session',
      organizationRole: 'member',
      memberType: 'member',
    },
  })
}

afterEach(() => {
  setServiceAuthenticatorForTests(null)
  setProvidersForTest()
  vi.unstubAllEnvs()
})

beforeEach(() => {
  vi.clearAllMocks()
  installProviders()
  // Organization module state defaults to identity: effective == entitled.
  moduleState.effectiveModules.mockImplementation(
    async (_org: string, entitled: readonly string[]) => ({
      data: [...entitled],
      error: null,
    })
  )
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [INTERNAL_KEY]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  issuesService.list.mockResolvedValue(okList())
  issuesService.create.mockResolvedValue({
    data: { object: 'projects.issue', id: 'iss_1' },
    error: null,
  })
  issuesService.update.mockResolvedValue({
    data: { object: 'projects.issue', id: 'iss_1' },
    error: null,
  })
  commentsService.create.mockResolvedValue({
    data: { object: 'projects.comment', id: 'cmt_1' },
    error: null,
  })
  calendarService.getMyWork.mockResolvedValue({
    data: { userId: USER, items: [] },
    error: null,
  })
  automationService.listNotifications.mockResolvedValue(okList())
})

describe('session tier', () => {
  it('lets a platform inspector read retained issue data without a customer session or module grant', async () => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        inspector: fakePrincipal({ scopes: ['projects.platform.read'] }),
      })
    )
    moduleState.effectiveModules.mockImplementation(async () => {
      throw new Error('Inspection must not resolve customer entitlement state')
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      { 'x-876-service-token': 'inspector' }
    )
    expect(response.status).toBe(200)
    expect(issuesService.list).toHaveBeenCalled()
    expect(verifier.verifySessionToken).not.toHaveBeenCalled()
    expect(access.resolveSessionAccess).not.toHaveBeenCalled()
    expect(moduleState.effectiveModules).not.toHaveBeenCalled()
  })
  it('does not allow an inspection credential to create issues', async () => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        inspector: fakePrincipal({ scopes: ['projects.platform.read'] }),
      })
    )
    const response = await requestJson(
      'POST',
      `/v1/organizations/${ORG}/issues`,
      { title: 'Unauthorized write' },
      { 'x-876-service-token': 'inspector' }
    )
    expect(response.status).toBe(403)
    expect(issuesService.create).not.toHaveBeenCalled()
    expect(verifier.verifySessionToken).not.toHaveBeenCalled()
  })
  it('rejects requests with no credential', async () => {
    const response = await requestJson('GET', `/v1/organizations/${ORG}/issues`)
    expect(response.status).toBe(401)
    expect(response.json.error?.code).toBe('projects/unauthorized')
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('rejects an invalid service token without trying the session', async () => {
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      { 'x-876-service-token': 'wrong' }
    )
    expect(response.status).toBe(401)
    expect(verifier.verifySessionToken).not.toHaveBeenCalled()
  })

  it('keeps serving a scoped service token without touching session verification', async () => {
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      { 'x-876-service-token': INTERNAL_KEY }
    )
    expect(response.status).toBe(200)
    expect(verifier.verifySessionToken).not.toHaveBeenCalled()
    expect(access.resolveSessionAccess).not.toHaveBeenCalled()
    expect(issuesService.list).toHaveBeenCalled()
  })

  it('rejects a forged bearer', async () => {
    verifier.verifySessionToken.mockResolvedValue(null)
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(401)
    expect(response.json.error?.code).toBe('projects/unauthorized')
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('rejects a token minted for another organization', async () => {
    verifier.verifySessionToken.mockResolvedValue({
      userId: USER,
      organizationId: 'org_other',
      realm: 'enterprise',
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(response.json.error?.code).toBe('projects/forbidden')
    expect(access.resolveSessionAccess).not.toHaveBeenCalled()
  })

  it('rejects a caller without the route permission', async () => {
    allowSession(['issues.view'], ['issues'])
    const response = await requestJson(
      'POST',
      `/v1/organizations/${ORG}/issues`,
      { title: 'Nope' },
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(issuesService.create).not.toHaveBeenCalled()
  })

  it('rejects a caller without the route module', async () => {
    allowSession(['issues.create'], ['projects'])
    const response = await requestJson(
      'POST',
      `/v1/organizations/${ORG}/issues`,
      { title: 'Nope' },
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(issuesService.create).not.toHaveBeenCalled()
  })

  it('rejects a revoked caller as forbidden', async () => {
    verifier.verifySessionToken.mockResolvedValue({
      userId: USER,
      organizationId: ORG,
      realm: 'enterprise',
    })
    access.resolveSessionAccess.mockResolvedValue({ status: 'denied' })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('reports an identity outage as unavailable, not as a denial', async () => {
    verifier.verifySessionToken.mockRejectedValue(
      new SessionIdentityUnavailable()
    )
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(503)
    expect(response.json.error?.code).toBe('projects/identity-unavailable')
  })

  it('denies a session caller whose organization disabled the route module', async () => {
    allowSession()
    moduleState.effectiveModules.mockResolvedValueOnce({
      data: [],
      error: null,
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('reports an organization module-state outage as unavailable', async () => {
    allowSession()
    const { getError } = await import('../errors.js')
    moduleState.effectiveModules.mockResolvedValueOnce({
      data: null,
      error: getError('projects/identity-unavailable'),
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(503)
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('serves a fully authorized session caller', async () => {
    allowSession()
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(200)
    expect(issuesService.list).toHaveBeenCalled()
  })

  it('passes only freshly verified modules to the matching entitlement provider', async () => {
    allowSession()
    const resolveModules = vi.fn(async () => ['issues'])
    installProviders({
      resolveModules,
      resolveTeamEntitlements: async () => null,
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      { ...sessionHeaders(), 'x-actor-modules': 'delivery,projects' }
    )
    expect(response.status).toBe(200)
    expect(resolveModules).toHaveBeenCalledExactlyOnceWith(ORG, ['issues'])
  })

  it('resolves independently selected entitlements without trusting identity module grants', async () => {
    allowSession()
    vi.stubEnv('IDENTITY_PROVIDER', '876')
    vi.stubEnv('ENTITLEMENTS_PROVIDER', 'local')
    const resolveModules = vi.fn(async () => [])
    installProviders({
      resolveModules,
      resolveTeamEntitlements: async () => null,
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      { ...sessionHeaders(), 'x-actor-modules': 'issues' }
    )
    expect(response.status).toBe(403)
    expect(resolveModules).toHaveBeenCalledExactlyOnceWith(ORG, undefined)
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('reports an entitlement-provider outage without granting session access', async () => {
    allowSession()
    installProviders({
      resolveModules: async () => null,
      resolveTeamEntitlements: async () => null,
    })
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/issues`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(503)
    expect(response.json.error?.code).toBe('projects/identity-unavailable')
    expect(issuesService.list).not.toHaveBeenCalled()
  })

  it('binds issue authorship to the token subject, not the request body', async () => {
    allowSession()
    const response = await requestJson(
      'POST',
      `/v1/organizations/${ORG}/issues`,
      { title: 'Session issue', creatorUserId: 'usr_impostor' },
      sessionHeaders()
    )
    expect(response.status).toBe(201)
    expect(issuesService.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ creatorUserId: USER }),
      expect.objectContaining({
        permissions: expect.arrayContaining(['issues.create']),
      })
    )
  })

  it('binds issue edits to the token subject', async () => {
    allowSession()
    const response = await requestJson(
      'PATCH',
      `/v1/organizations/${ORG}/issues/ISS-1`,
      { title: 'Edited', actorUserId: 'usr_impostor' },
      sessionHeaders()
    )
    expect(response.status).toBe(200)
    expect(issuesService.update).toHaveBeenCalledWith(
      ORG,
      'ISS-1',
      expect.objectContaining({ actorUserId: USER }),
      expect.anything()
    )
  })

  it('binds comment authorship to the token subject', async () => {
    allowSession(['comments.create', 'comments.view'], ['issues'])
    const response = await requestJson(
      'POST',
      `/v1/organizations/${ORG}/issues/ISS-1/comments`,
      { body: 'Session comment', authorUserId: 'usr_impostor' },
      sessionHeaders()
    )
    expect(response.status).toBe(201)
    expect(commentsService.create).toHaveBeenCalledWith(
      ORG,
      'ISS-1',
      expect.objectContaining({ authorUserId: USER }),
      { type: 'user', id: USER }
    )
  })

  it('keeps my-work scoped to the session caller', async () => {
    allowSession(['issues.view'], ['issues'])
    const forbidden = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work?userId=usr_other`,
      undefined,
      sessionHeaders()
    )
    expect(forbidden.status).toBe(403)
    expect(calendarService.getMyWork).not.toHaveBeenCalled()
    const schedule = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work/schedule?userId=usr_other`,
      undefined,
      sessionHeaders()
    )
    expect(schedule.status).toBe(403)
    expect(calendarService.getMyWorkSchedule).not.toHaveBeenCalled()

    const allowed = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work?userId=${USER}`,
      undefined,
      sessionHeaders()
    )
    expect(allowed.status).toBe(200)
    expect(calendarService.getMyWork).toHaveBeenCalledWith(
      ORG,
      USER,
      ['issues'],
      undefined,
      { allowUnassignedWorkspace: true, readableProjectIds: null },
      { timeZone: undefined }
    )
  })

  it('serves composed surfaces to any one of the listed permissions', async () => {
    allowSession(['delivery.view'], ['delivery'])
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work?userId=${USER}`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(200)
    expect(calendarService.getMyWork).toHaveBeenCalledWith(
      ORG,
      USER,
      ['delivery'],
      undefined,
      { allowUnassignedWorkspace: true, readableProjectIds: null },
      { timeZone: undefined }
    )
  })

  it('denies composed surfaces when none of the listed permissions is held', async () => {
    allowSession(['labels.view'], ['projects'])
    const schedule = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work/schedule?userId=${USER}`,
      undefined,
      sessionHeaders()
    )
    expect(schedule.status).toBe(403)
    expect(calendarService.getMyWorkSchedule).not.toHaveBeenCalled()
    const response = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/my-work?userId=${USER}`,
      undefined,
      sessionHeaders()
    )
    expect(response.status).toBe(403)
    expect(calendarService.getMyWork).not.toHaveBeenCalled()
  })

  it('keeps notifications scoped to the session caller', async () => {
    allowSession(['projects.view'], ['projects'])
    const forbidden = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/notifications?userId=usr_other`,
      undefined,
      sessionHeaders()
    )
    expect(forbidden.status).toBe(403)
    expect(automationService.listNotifications).not.toHaveBeenCalled()

    const allowed = await requestJson(
      'GET',
      `/v1/organizations/${ORG}/notifications?userId=${USER}`,
      undefined,
      sessionHeaders()
    )
    expect(allowed.status).toBe(200)
    expect(automationService.listNotifications).toHaveBeenCalledWith(
      ORG,
      USER,
      {},
      undefined
    )
  })
})
