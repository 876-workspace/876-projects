import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { getError } from '../../../http/errors.js'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'

const mocks = vi.hoisted(() => ({
  verifyDelegationToken: vi.fn(),
  retrieveBrief: vi.fn(),
  phaseIsInProject: vi.fn(),
  retrieveExecution: vi.fn(),
  hasBriefAttemptInRun: vi.fn(),
  hasBriefAttemptByOtherExecution: vi.fn(),
  addBriefNote: vi.fn(),
  updateBrief: vi.fn(),
  createDecision: vi.fn(),
  updateDecision: vi.fn(),
  createScopedDecision: vi.fn(),
  updateDecisionReferences: vi.fn(),
  getBriefContext: vi.fn(),
  joinBriefAttempt: vi.fn(),
  addPhaseNote: vi.fn(),
  createPlanWork: vi.fn(),
  linksUpdatePlan: vi.fn(),
  recordAuthenticatedExecutionActivity: vi.fn(),
}))

// The project-visibility guard has its own tests (plans.access.routes.test.ts).
vi.mock('../../software/project-access.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../software/project-access.js')>()
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    ...actual,
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
    requireProjectAccessVia: () => pass,
    attachOrganizationProjectScope: () => pass,
  }
})
vi.mock('../delivery.access.js', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    guardRun: pass,
    guardBrief: pass,
    guardPhase: pass,
    guardPlan: pass,
    guardGoal: pass,
    guardApproval: pass,
    guardExecution: pass,
    guardReport: pass,
    guardStep: pass,
    guardVerification: pass,
    guardDependency: pass,
    guardCriterion: pass,
    guardCleanupReceipt: pass,
    guardIssue: pass,
    guardAccessRequest: pass,
    guardDelegationToken: pass,
    guardDelegationBody: pass,
    guardDecision: pass,
  }
})
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery.plan-service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.plan-service.js')>()
  return {
    ...actual,
    retrieveBrief: mocks.retrieveBrief,
    phaseIsInProject: mocks.phaseIsInProject,
    addBriefNote: mocks.addBriefNote,
    updateBrief: mocks.updateBrief,
    createDecision: mocks.createDecision,
    updateDecision: mocks.updateDecision,
  }
})
vi.mock('../delivery.phase-service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.phase-service.js')>()
  return {
    ...actual,
    createScopedDecision: mocks.createScopedDecision,
  }
})
vi.mock('../delivery.decision-references.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.decision-references.js')>()
  return {
    ...actual,
    updateDecisionReferences: mocks.updateDecisionReferences,
  }
})
vi.mock('../delivery.execution-service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.execution-service.js')>()
  return {
    ...actual,
    retrieveExecution: mocks.retrieveExecution,
    hasBriefAttemptInRun: mocks.hasBriefAttemptInRun,
    hasBriefAttemptByOtherExecution: mocks.hasBriefAttemptByOtherExecution,
    joinBriefAttempt: mocks.joinBriefAttempt,
  }
})
vi.mock('../delivery.context-service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.context-service.js')>()
  return {
    ...actual,
    getBriefContext: mocks.getBriefContext,
  }
})
vi.mock('../../plans/plan-phases.service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../plans/plan-phases.service.js')>()
  return {
    ...actual,
    addNote: mocks.addPhaseNote,
  }
})
vi.mock('../../plans/plans.service.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../plans/plans.service.js')>()
  return {
    ...actual,
    createWork: mocks.createPlanWork,
    linksUpdate: mocks.linksUpdatePlan,
  }
})
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../agent-sessions/agent-session.activity.js', () => ({
  agentSessionActivity: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { createDeliveryRouter } from '../delivery.routes.js'
import { createPlansRouter } from '../../plans/plans.routes.js'
import { getActorUserId } from '../../../http/session-auth.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'

const BASE = '/v1/organizations/org_1/delivery'
const PLANS_BASE = '/v1/organizations/org_1/projects/prj_1/plans'

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createDeliveryRouter())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

function makeWorkerClaims(overrides: Record<string, unknown> = {}) {
  return {
    tokenId: 'dtok_1',
    executionId: 'agex_worker_1',
    runId: 'imprun_1',
    projectId: 'prj_1',
    issueIds: ['iss_1'],
    scopeRole: 'worker' as const,
    capabilities: ROLE_CAPABILITIES.worker,
    ...overrides,
  }
}

describe('Phase 5 review fixes — HTTP route tests with worker credentials (Items 1, 3, 7, 8)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
    mocks.hasBriefAttemptInRun.mockResolvedValue(false)
    mocks.hasBriefAttemptByOtherExecution.mockResolvedValue(false)
    mocks.phaseIsInProject.mockResolvedValue(false)
    mocks.retrieveBrief.mockResolvedValue({
      data: {
        id: 'impbrf_1',
        runId: 'imprun_2',
        phaseId: 'pphase_1',
        key: '01-phase',
        title: 'Phase 1',
        status: 'running',
      },
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_worker_1',
        runId: 'imprun_1',
        briefId: 'impbrf_1',
      },
      error: null,
    })
    mocks.getBriefContext.mockResolvedValue({
      data: {
        brief: { id: 'impbrf_1' },
        markdown: '## Brief 01-phase (r1)',
      },
      error: null,
    })
    mocks.joinBriefAttempt.mockResolvedValue({
      data: {
        created: true,
        brief: { id: 'impbrf_1', runId: 'imprun_2' },
        execution: { id: 'agex_worker_2', briefId: 'impbrf_1' },
      },
      error: null,
    })
    mocks.addBriefNote.mockResolvedValue({
      data: {
        id: 'pnote_1',
        briefId: 'impbrf_1',
        kind: 'progress',
        bodyMarkdown: 'ok',
        authorUserId: null,
        authorExecutionId: 'agex_worker_1',
      },
      error: null,
    })
    mocks.updateBrief.mockResolvedValue({
      data: { id: 'impbrf_1', title: 'Updated' },
      error: null,
    })
    mocks.createDecision.mockResolvedValue({
      data: { id: 'dec_1', number: 1, title: 'D1' },
      error: null,
    })
    mocks.createScopedDecision.mockResolvedValue({
      data: { id: 'dec_2', number: 2, title: 'D2' },
      error: null,
    })
    mocks.updateDecision.mockResolvedValue({
      data: { id: 'dec_1', status: 'agreed' },
      error: null,
    })
    mocks.updateDecisionReferences.mockResolvedValue({
      data: { added: [], removed: [] },
      error: null,
    })
    mocks.addPhaseNote.mockResolvedValue({
      data: { id: 'pnote_phase_1', authorUserId: null },
      error: null,
    })
    mocks.createPlanWork.mockResolvedValue({
      data: { issue: { id: 'iss_1' } },
      error: null,
    })
    mocks.linksUpdatePlan.mockResolvedValue({
      data: { id: 'plan_1', associations: [] },
      error: null,
    })
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  it('Item 1: worker in Run 1 keeps read, context, and note access on its attempt Brief after the Brief moved to Run 2', async () => {
    // Brief is now in imprun_2, while worker 1's grant is for imprun_1 and its execution is on impbrf_1.
    mocks.verifyDelegationToken.mockResolvedValue({
      data: makeWorkerClaims({
        executionId: 'agex_worker_1',
        runId: 'imprun_1',
      }),
      error: null,
    })
    mocks.retrieveBrief.mockResolvedValue({
      data: {
        id: 'impbrf_1',
        runId: 'imprun_2',
        phaseId: 'pphase_1',
        key: '01-phase',
      },
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_worker_1',
        runId: 'imprun_1',
        briefId: 'impbrf_1',
      },
      error: null,
    })

    const app = buildApp()
    const auth = 'Bearer pjdt_worker1'

    const briefRes = await request(app)
      .get(`${BASE}/briefs/impbrf_1`)
      .set('authorization', auth)
    expect(briefRes.status).toBe(200)

    const ctxRes = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context?executionId=agex_worker_1`)
      .set('authorization', auth)
    expect(ctxRes.status).toBe(200)

    const noteRes = await request(app)
      .post(`${BASE}/briefs/impbrf_1/notes`)
      .set('authorization', auth)
      .send({ kind: 'progress', bodyMarkdown: 'Finished after move' })
    expect(noteRes.status).toBe(201)
    expect(mocks.addBriefNote).toHaveBeenCalledWith(
      'org_1',
      'impbrf_1',
      expect.objectContaining({
        authorExecutionId: 'agex_worker_1',
      }),
      { actorUserId: null }
    )
  })

  it('Item 3 + B1: unattached worker in Run 2 can retry a phase Brief only when its grant explicitly names that Brief or phase; unrelated or bound same-project workers are refused 403, while orchestrators retain project-phase access', async () => {
    mocks.retrieveBrief.mockResolvedValue({
      data: {
        id: 'impbrf_1',
        runId: 'imprun_1',
        phaseId: 'pphase_1',
        key: '01-phase',
      },
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_worker_2',
        runId: 'imprun_2',
        briefId: null,
      },
      error: null,
    })
    mocks.phaseIsInProject.mockImplementation(
      async (_org: string, phaseId: string, projectId: string) =>
        phaseId === 'pphase_1' && projectId === 'prj_1'
    )

    const app = buildApp()

    // 1. Positive (Item 3 + B1): unattached worker whose grant names briefId: impbrf_1 can read context and POST /attempts.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_2',
        runId: 'imprun_2',
        projectId: 'prj_1',
        briefId: 'impbrf_1',
      }),
      error: null,
    })
    const ctxOk = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context`)
      .set('authorization', 'Bearer pjdt_worker2_brief')
    expect(ctxOk.status).toBe(200)

    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_2',
        runId: 'imprun_2',
        projectId: 'prj_1',
        briefId: 'impbrf_1',
      }),
      error: null,
    })
    const retryOk = await request(app)
      .post(`${BASE}/briefs/impbrf_1/attempts`)
      .set('authorization', 'Bearer pjdt_worker2_brief')
      .send({})
    expect(retryOk.status).toBe(201)
    expect(mocks.joinBriefAttempt).toHaveBeenCalledWith(
      'org_1',
      'impbrf_1',
      expect.objectContaining({ sessionId: 'agex_worker_2' })
    )

    // 2. Positive (B1): unattached worker whose grant names phaseId: pphase_1 can also join that phase Brief.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_2',
        runId: 'imprun_2',
        projectId: 'prj_1',
        phaseId: 'pphase_1',
      }),
      error: null,
    })
    const phaseGrantOk = await request(app)
      .post(`${BASE}/briefs/impbrf_1/attempts`)
      .set('authorization', 'Bearer pjdt_worker2_phase')
      .send({})
    expect(phaseGrantOk.status).toBe(201)

    // 3. B1 negative: unattached worker in Run 2 WITHOUT briefId/phaseId in grant is DENIED 403 on read, context, notes, and attempts.
    for (const [method, path] of [
      ['get', `${BASE}/briefs/impbrf_1`],
      ['get', `${BASE}/briefs/impbrf_1/context`],
      ['post', `${BASE}/briefs/impbrf_1/notes`],
      ['post', `${BASE}/briefs/impbrf_1/attempts`],
    ] as const) {
      mocks.verifyDelegationToken.mockResolvedValueOnce({
        data: makeWorkerClaims({
          executionId: 'agex_worker_2',
          runId: 'imprun_2',
          projectId: 'prj_1',
        }),
        error: null,
      })
      const req =
        method === 'get'
          ? request(app).get(path)
          : request(app)
              .post(path)
              .send(
                path.endsWith('/notes')
                  ? { kind: 'progress', bodyMarkdown: 'Unauthorized note' }
                  : {}
              )
      const res = await req.set('authorization', 'Bearer pjdt_unscoped_worker')
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(403)
      expect(res.body.error.code).toBe('projects/forbidden')
    }

    // 4. B1 negative: even WITH grant.briefId, an unattached worker cannot inject notes onto another Run's Brief before joining.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_2',
        runId: 'imprun_2',
        projectId: 'prj_1',
        briefId: 'impbrf_1',
      }),
      error: null,
    })
    const noteBeforeJoin = await request(app)
      .post(`${BASE}/briefs/impbrf_1/notes`)
      .set('authorization', 'Bearer pjdt_worker2_brief')
      .send({ kind: 'progress', bodyMarkdown: 'Injected before joining' })
    expect(noteBeforeJoin.status).toBe(403)

    // 5. B1 negative: worker ALREADY BOUND to impbrf_other is DENIED 403 on impbrf_1 (same project, same Run, or phase-only), even if grant.phaseId matches!
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_bound_other',
        runId: 'imprun_1',
        briefId: 'impbrf_other',
      },
      error: null,
    })
    for (const briefRunId of ['imprun_1', null] as const) {
      mocks.retrieveBrief.mockResolvedValue({
        data: {
          id: 'impbrf_1',
          runId: briefRunId,
          phaseId: 'pphase_1',
          key: '01-phase',
        },
        error: null,
      })
      for (const [method, path] of [
        ['get', `${BASE}/briefs/impbrf_1`],
        ['post', `${BASE}/briefs/impbrf_1/notes`],
        ['post', `${BASE}/briefs/impbrf_1/attempts`],
      ] as const) {
        mocks.verifyDelegationToken.mockResolvedValueOnce({
          data: makeWorkerClaims({
            executionId: 'agex_bound_other',
            runId: 'imprun_1',
            projectId: 'prj_1',
            phaseId: 'pphase_1',
          }),
          error: null,
        })
        const req =
          method === 'get'
            ? request(app).get(path)
            : request(app)
                .post(path)
                .send(
                  path.endsWith('/notes')
                    ? { kind: 'progress', bodyMarkdown: 'Cross-brief note' }
                    : {}
                )
        const res = await req.set('authorization', 'Bearer pjdt_bound_other')
        expect(
          res.status,
          `bound worker ${method.toUpperCase()} ${path} (runId=${String(briefRunId)})`
        ).toBe(403)
      }
    }

    // 6. B1 positive: orchestrator in Run 2 retains project-phase access (read, note, attempts).
    mocks.retrieveBrief.mockResolvedValue({
      data: {
        id: 'impbrf_1',
        runId: 'imprun_1',
        phaseId: 'pphase_1',
        key: '01-phase',
      },
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_orch_2',
        runId: 'imprun_2',
        briefId: null,
      },
      error: null,
    })
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_orch_2',
        runId: 'imprun_2',
        projectId: 'prj_1',
        scopeRole: 'orchestrator',
        capabilities: ROLE_CAPABILITIES.orchestrator,
      }),
      error: null,
    })
    const orchGet = await request(app)
      .get(`${BASE}/briefs/impbrf_1`)
      .set('authorization', 'Bearer pjdt_orch2')
    expect(orchGet.status).toBe(200)

    // 7. Worker from a different project in the same organization is denied 403 even with matching briefId/phaseId.
    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_other_proj',
        runId: 'imprun_other_proj',
        briefId: null,
      },
      error: null,
    })
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_other_proj',
        runId: 'imprun_other_proj',
        projectId: 'prj_other',
        briefId: 'impbrf_1',
        phaseId: 'pphase_1',
      }),
      error: null,
    })
    const foreignDenied = await request(app)
      .post(`${BASE}/briefs/impbrf_1/attempts`)
      .set('authorization', 'Bearer pjdt_other_proj')
      .send({})
    expect(foreignDenied.status).toBe(403)
    expect(foreignDenied.body.error.code).toBe('projects/forbidden')
  })

  it('Item 7: worker credential cannot query Brief context with another Execution ID, and orchestrator cannot pass an Execution from another Run or Brief', async () => {
    const app = buildApp()
    mocks.retrieveBrief.mockResolvedValue({
      data: {
        id: 'impbrf_1',
        runId: 'imprun_1',
        phaseId: 'pphase_1',
        key: '01-phase',
      },
      error: null,
    })

    // 1. Worker passing another executionId -> 403 before reaching getBriefContext.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_1',
        runId: 'imprun_1',
      }),
      error: null,
    })
    const workerHijack = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context?executionId=agex_victim_other_run`)
      .set('authorization', 'Bearer pjdt_worker1')
    expect(workerHijack.status).toBe(403)
    expect(workerHijack.body.error.code).toBe('projects/forbidden')
    expect(mocks.getBriefContext).not.toHaveBeenCalled()

    // 2. Orchestrator passing an executionId from another Run -> 403.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_orch_1',
        runId: 'imprun_1',
        scopeRole: 'orchestrator',
        capabilities: ROLE_CAPABILITIES.orchestrator,
      }),
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValueOnce({
      data: {
        id: 'agex_other_run',
        runId: 'imprun_other',
        briefId: 'impbrf_1',
      },
      error: null,
    })
    const orchCrossRun = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context?executionId=agex_other_run`)
      .set('authorization', 'Bearer pjdt_orch1')
    expect(orchCrossRun.status).toBe(403)
    expect(mocks.getBriefContext).not.toHaveBeenCalled()

    // 3. Orchestrator passing an executionId attached to a different Brief in the same Run -> 403.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_orch_1',
        runId: 'imprun_1',
        scopeRole: 'orchestrator',
        capabilities: ROLE_CAPABILITIES.orchestrator,
      }),
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValueOnce({
      data: {
        id: 'agex_other_brief',
        runId: 'imprun_1',
        briefId: 'impbrf_other',
      },
      error: null,
    })
    const orchOtherBrief = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context?executionId=agex_other_brief`)
      .set('authorization', 'Bearer pjdt_orch1')
    expect(orchOtherBrief.status).toBe(403)
    expect(mocks.getBriefContext).not.toHaveBeenCalled()

    // 4. Service key passing invalid executionId gets 404 from service when rejected.
    mocks.getBriefContext.mockResolvedValueOnce({
      data: null,
      error: getError('projects/execution-not-found'),
    })
    const serviceBadExec = await request(app)
      .get(`${BASE}/briefs/impbrf_1/context?executionId=agex_foreign`)
      .set('x-876-service-token', 'platform')
    expect(serviceBadExec.status).toBe(404)
    expect(serviceBadExec.body.error.code).toBe('projects/execution-not-found')
  })

  it('Item 8: delegated worker sending x-actor-user-id cannot impersonate a human on Brief notes, whereas a non-delegated service credential can attest x-actor-user-id across every delivery/plan caller', async () => {
    const app = buildApp()

    // 1. Delegated worker spoofing x-actor-user-id on POST /delivery/briefs/:briefId/notes -> actorUserId MUST be null!
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_1',
        runId: 'imprun_2',
      }),
      error: null,
    })
    const workerNote = await request(app)
      .post(`${BASE}/briefs/impbrf_1/notes`)
      .set('authorization', 'Bearer pjdt_worker1')
      .set('x-actor-user-id', 'usr_victim_human')
      .send({ kind: 'progress', bodyMarkdown: 'Spoofed header attempt' })
    expect(workerNote.status).toBe(201)
    expect(mocks.addBriefNote).toHaveBeenCalledWith(
      'org_1',
      'impbrf_1',
      expect.objectContaining({
        kind: 'progress',
        authorExecutionId: 'agex_worker_1',
      }),
      { actorUserId: null }
    )

    // 2. Delegated worker also cannot supply body.authorUserId -> 403.
    mocks.verifyDelegationToken.mockResolvedValueOnce({
      data: makeWorkerClaims({
        executionId: 'agex_worker_1',
        runId: 'imprun_2',
      }),
      error: null,
    })
    const workerBodyImpersonation = await request(app)
      .post(`${BASE}/briefs/impbrf_1/notes`)
      .set('authorization', 'Bearer pjdt_worker1')
      .send({
        kind: 'progress',
        bodyMarkdown: 'Body spoof',
        authorUserId: 'usr_victim_human',
      })
    expect(workerBodyImpersonation.status).toBe(403)

    // 3. First-party non-delegated service credential DOES pass x-actor-user-id to every caller in delivery.controller.ts & plans.routes.ts.
    const svcBriefNote = await request(app)
      .post(`${BASE}/briefs/impbrf_1/notes`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ kind: 'progress', bodyMarkdown: 'BFF attested note' })
    expect(svcBriefNote.status).toBe(201)
    expect(mocks.addBriefNote).toHaveBeenLastCalledWith(
      'org_1',
      'impbrf_1',
      expect.any(Object),
      { actorUserId: 'usr_real_human' }
    )

    const svcUpdateBrief = await request(app)
      .patch(`${BASE}/briefs/impbrf_1`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ title: 'Edited by human via BFF' })
    expect(svcUpdateBrief.status).toBe(200)
    expect(mocks.updateBrief).toHaveBeenCalledWith(
      'org_1',
      'impbrf_1',
      expect.objectContaining({ title: 'Edited by human via BFF' }),
      { actorUserId: 'usr_real_human' }
    )

    const svcCreateDecision = await request(app)
      .post(`${BASE}/runs/imprun_1/decisions`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ title: 'Use Postgres', bodyMarkdown: 'Durable' })
    expect(svcCreateDecision.status).toBe(201)
    expect(mocks.createDecision).toHaveBeenCalledWith(
      'org_1',
      'imprun_1',
      expect.any(Object),
      expect.objectContaining({ actorUserId: null, verifiedPersonId: null })
    )

    const svcPlanDecision = await request(app)
      .post(`${BASE}/plans/plan_1/decisions`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ title: 'Plan decision', bodyMarkdown: 'Agreed' })
    expect(svcPlanDecision.status).toBe(201)
    expect(mocks.createScopedDecision).toHaveBeenCalledWith(
      'org_1',
      { planId: 'plan_1' },
      expect.any(Object),
      expect.objectContaining({ actorUserId: null, verifiedPersonId: null })
    )

    const svcPhaseDecision = await request(app)
      .post(`${BASE}/phases/pphase_1/decisions`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ title: 'Phase decision', bodyMarkdown: 'Agreed' })
    expect(svcPhaseDecision.status).toBe(201)
    expect(mocks.createScopedDecision).toHaveBeenLastCalledWith(
      'org_1',
      { phaseId: 'pphase_1' },
      expect.any(Object),
      expect.objectContaining({ actorUserId: null, verifiedPersonId: null })
    )

    const svcUpdateDecision = await request(app)
      .patch(`${BASE}/decisions/dec_1`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ status: 'accepted' })
    expect(svcUpdateDecision.status).toBe(200)
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      'org_1',
      'dec_1',
      expect.any(Object),
      expect.objectContaining({ actorUserId: null, verifiedPersonId: null })
    )

    const svcDecisionRefs = await request(app)
      .patch(`${BASE}/decisions/dec_1/references`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ add: [] })
    expect(svcDecisionRefs.status).toBe(200)
    expect(mocks.updateDecisionReferences).toHaveBeenCalledWith(
      'org_1',
      'dec_1',
      expect.any(Object),
      { userId: 'usr_real_human', executionId: null }
    )

    const svcPhaseNote = await request(app)
      .post(`${PLANS_BASE}/plan_1/phases/pphase_1/notes`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_real_human')
      .send({ kind: 'progress', bodyMarkdown: 'Phase note' })
    expect(svcPhaseNote.status).toBe(201)
    expect(mocks.addPhaseNote).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      'pphase_1',
      expect.any(Object),
      { actorUserId: 'usr_real_human' }
    )

    // 4. Shared getActorUserId helper unit invariants: rejects worker/delegated/operator-read/unauth, prefers verified session.
    const makeReq = (actorHeader?: string) =>
      ({
        header: (name: string) =>
          name.toLowerCase() === 'x-actor-user-id' ? actorHeader : undefined,
      }) as unknown as express.Request
    const makeRes = (locals: Record<string, unknown>) =>
      ({ locals }) as unknown as express.Response

    expect(
      getActorUserId(
        makeReq('usr_spoofed'),
        makeRes({
          projectsAuth: { userId: null, role: 'worker' },
          projectsDelegation: { executionId: 'agex_1' },
        })
      )
    ).toBeNull()
    expect(
      getActorUserId(
        makeReq('usr_spoofed'),
        makeRes({
          projectsAuth: { userId: null, role: 'service' },
          projectsDelegation: { executionId: 'agex_1' },
        })
      )
    ).toBeNull()
    expect(
      getActorUserId(
        makeReq('usr_spoofed'),
        makeRes({
          projectsAuth: { userId: null, role: 'operator-read' },
        })
      )
    ).toBeNull()
    expect(getActorUserId(makeReq('usr_spoofed'), makeRes({}))).toBeNull()
    expect(
      getActorUserId(
        makeReq('usr_spoofed'),
        makeRes({
          session: { userId: 'usr_verified_session' },
          projectsAuth: { userId: null, role: 'service' },
        })
      )
    ).toBe('usr_verified_session')
    expect(
      getActorUserId(
        makeReq('  usr_attested  '),
        makeRes({
          projectsAuth: { userId: null, role: 'service' },
        })
      )
    ).toBe('usr_attested')

    // Nit 6: POST /:planId/work and PUT /:planId/links prefer getActorUserId(req, res) over body.authorUserId.
    const planWorkRes = await request(app)
      .post(`${PLANS_BASE}/plan_1/work`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_header_actor')
      .send({
        input: {
          action: 'create-issues',
          items: [{ title: 'Work item from plan' }],
        },
        authorUserId: 'usr_body_spoof',
      })
    expect(planWorkRes.status).toBe(201)
    expect(mocks.createPlanWork).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        action: 'create-issues',
        items: [{ title: 'Work item from plan' }],
      }),
      'usr_header_actor'
    )

    const planLinksRes = await request(app)
      .put(`${PLANS_BASE}/plan_1/links`)
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_header_actor')
      .send({
        associations: [],
        authorUserId: 'usr_body_spoof',
      })
    expect(planLinksRes.status).toBe(200)
    expect(mocks.linksUpdatePlan).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      [],
      'usr_header_actor',
      undefined
    )
  })

  it('delivery Decision create/update endpoints take actorUserId from verified session only, never x-actor-user-id', async () => {
    setProvidersForTest({
      identity: {
        ...providers.identity,
        verifySessionToken: vi.fn(async (token: string) =>
          token === 'good-session'
            ? {
                userId: 'usr_verified',
                organizationId: 'org_1',
                realm: 'enterprise',
              }
            : null
        ),
        resolveSessionAccess: vi.fn(
          async ({ organizationId }: { organizationId: string }) => ({
            status: 'ok' as const,
            access: {
              userId: 'usr_verified',
              organizationId,
              appId: 'projects',
              modules: ['delivery'],
              permissions: ['projects.edit'],
            },
          })
        ),
      },
    })
    try {
      const app = buildApp()
      const routes = [
        {
          method: 'post' as const,
          path: `${BASE}/runs/imprun_1/decisions`,
          body: { title: 'Run D', bodyMarkdown: 'Body' },
          mock: mocks.createDecision,
        },
        {
          method: 'post' as const,
          path: `${BASE}/plans/plan_1/decisions`,
          body: { title: 'Plan D', bodyMarkdown: 'Body' },
          mock: mocks.createScopedDecision,
        },
        {
          method: 'post' as const,
          path: `${BASE}/phases/pphase_1/decisions`,
          body: { title: 'Phase D', bodyMarkdown: 'Body' },
          mock: mocks.createScopedDecision,
        },
        {
          method: 'patch' as const,
          path: `${BASE}/decisions/dec_1`,
          body: { status: 'accepted' },
          mock: mocks.updateDecision,
        },
      ]

      for (const route of routes) {
        route.mock.mockClear()
        const bare = await request(app)
          [route.method](route.path)
          .set('x-876-service-token', 'platform')
          .set('x-actor-user-id', 'usr_forged')
          .send(route.body)
        expect(bare.status).toBeLessThan(300)
        expect(route.mock).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          expect.objectContaining({
            actorUserId: null,
            verifiedPersonId: null,
          })
        )

        const attested = await request(app)
          [route.method](route.path)
          .set('x-876-service-token', 'platform')
          .set('x-actor-session-token', 'good-session')
          .set('x-actor-user-id', 'usr_forged')
          .send(route.body)
        expect(attested.status).toBeLessThan(300)
        expect(route.mock).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          expect.objectContaining({
            actorUserId: 'usr_verified',
            verifiedPersonId: 'usr_verified',
          })
        )
      }
    } finally {
      setProvidersForTest()
    }
  })
})
