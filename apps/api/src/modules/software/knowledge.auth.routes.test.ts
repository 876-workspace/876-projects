import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  effectiveModules: vi.fn(),
  verifyDelegationToken: vi.fn(),
  recordAuthenticatedExecutionActivity: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    softwareEntity: { findFirst: vi.fn() },
    softwareStatement: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    softwareStatementRevision: { create: vi.fn() },
    softwareExample: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    behaviourChange: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
    glossaryTerm: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    glossaryTermRevision: { create: vi.fn() },
    verification: { findMany: vi.fn() },
    softwareBindingLink: { findMany: vi.fn() },
    activityEvent: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
  retrieve: mocks.retrieveProject,
}))
vi.mock('../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity:
    mocks.recordAuthenticatedExecutionActivity,
}))

import { createBehaviourRouter } from '../behaviour/behaviour.routes.js'
import '../delivery/index.js'
import { createGlossaryRouter } from '../glossary/glossary.routes.js'
import { createKnowledgeRouter } from './knowledge.routes.js'

const ORG = 'org_1'
const TENANT = 'ten_1'
const PROJECT = 'prj_1'
const OTHER_PROJECT = 'prj_2'
const ENTITY = 'swent_1'
const STATEMENT = 'swstmt_1'
const EXAMPLE = 'swex_1'
const CHANGE = 'bchg_1'
const TERM = 'glos_1'
const SERVICE_TOKEN = 'scoped-service-token'
const WORKER_TOKEN = 'pjdt_worker_secret'
const PERSON_TOKEN = 'verified-person-session'
const NOW = 1792199000n

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId',
    createKnowledgeRouter()
  )
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/behaviour-changes',
    createBehaviourRouter()
  )
  app.use('/v1/organizations/:organizationId', createGlossaryRouter())
  app.use(errorHandler)
  return app
}

const baseStatementRow = {
  id: STATEMENT,
  tenantId: TENANT,
  projectId: PROJECT,
  entityId: ENTITY,
  key: 'late-fee',
  kind: 'rule',
  title: 'Late fee',
  statement: 'A late fee is 2 percent.',
  why: null,
  scope: 'organization',
  intent: 'proposed',
  observed: 'unknown',
  observedText: null,
  observedCommit: null,
  risk: 'low',
  question: null,
  recommendedAnswer: null,
  answeredByUserId: null,
  answeredAt: null,
  reviewedByUserId: null,
  reviewedAt: null,
  decisionId: null,
  issueId: null,
  revision: 1,
  createdByUserId: null,
  createdByExecutionId: 'agex_worker_1',
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const baseExampleRow = {
  id: EXAMPLE,
  tenantId: TENANT,
  projectId: PROJECT,
  entityId: ENTITY,
  statementId: STATEMENT,
  title: 'Overdue invoice',
  given: 'An invoice of $100 is 10 days overdue',
  when: 'Late fee runs',
  then: 'A $2 fee is added',
  inputJson: null,
  expectedJson: null,
  confirmedByUserId: null,
  confirmedAt: null,
  revision: 1,
  createdByUserId: null,
  createdByExecutionId: 'agex_worker_1',
  createdAt: NOW,
  updatedAt: NOW,
}

const baseChangeRow = {
  id: CHANGE,
  tenantId: TENANT,
  projectId: PROJECT,
  entityId: ENTITY,
  statementId: STATEMENT,
  category: 'changed',
  summary: 'Late fee applies after 14 days',
  before: null,
  after: null,
  risk: 'medium',
  pullRequest: null,
  commit: null,
  issueId: null,
  needsReview: true,
  reviewedByUserId: null,
  reviewedAt: null,
  surprised: false,
  createdByUserId: null,
  createdByExecutionId: 'agex_worker_1',
  createdAt: NOW,
  updatedAt: NOW,
}

const baseTermRow = {
  id: TERM,
  tenantId: TENANT,
  projectId: PROJECT,
  context: '',
  term: 'Invoice',
  definition: 'A request for payment.',
  avoid: [],
  status: 'proposed',
  source: 'manual',
  knowledgeSourceId: null,
  revision: 1,
  createdByUserId: null,
  createdByExecutionId: 'agex_worker_1',
  createdAt: NOW,
  updatedAt: NOW,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
  )
  mocks.resolveTenant.mockResolvedValue({ id: TENANT, organizationId: ORG })
  mocks.resolveProject.mockImplementation(
    async (_tenantId: string, ref: string) =>
      ref === PROJECT || ref === OTHER_PROJECT
        ? { id: ref, key: ref.toUpperCase() }
        : null
  )
  mocks.retrieveProject.mockImplementation(
    async (_org: string, ref: string) => ({
      data: { id: ref, key: ref.toUpperCase() },
      error: null,
    })
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      tenantId: TENANT,
      visibility: 'organization',
    })
  )
  mocks.prisma.project.findMany.mockResolvedValue([])
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
    id: ENTITY,
    key: 'late-fees',
    name: 'Late fees',
    kind: 'business-rule',
  })
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.activityEvent.create.mockResolvedValue({})
  mocks.prisma.softwareStatement.findFirst.mockResolvedValue(baseStatementRow)
  mocks.prisma.softwareStatement.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      ...baseStatementRow,
      ...data,
    })
  )
  mocks.prisma.softwareStatement.updateMany.mockResolvedValue({ count: 1 })
  mocks.prisma.softwareStatement.findUniqueOrThrow.mockImplementation(
    async () => ({
      ...baseStatementRow,
      revision: 2,
      intent: 'agreed',
      answeredByUserId: 'usr_verified',
      answeredAt: NOW,
      reviewedByUserId: 'usr_verified',
      reviewedAt: NOW,
    })
  )
  mocks.prisma.softwareStatementRevision.create.mockResolvedValue({})
  mocks.prisma.softwareExample.findFirst.mockResolvedValue(baseExampleRow)
  mocks.prisma.softwareExample.updateMany.mockResolvedValue({ count: 1 })
  mocks.prisma.softwareExample.findUniqueOrThrow.mockResolvedValue({
    ...baseExampleRow,
    revision: 2,
    confirmedByUserId: 'usr_verified',
    confirmedAt: NOW,
  })
  mocks.prisma.behaviourChange.findFirst.mockResolvedValue(baseChangeRow)
  mocks.prisma.behaviourChange.update.mockResolvedValue({
    ...baseChangeRow,
    reviewedByUserId: 'usr_verified',
    reviewedAt: NOW,
    needsReview: false,
  })
  mocks.prisma.glossaryTerm.findFirst.mockResolvedValue(baseTermRow)
  mocks.prisma.glossaryTerm.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      ...baseTermRow,
      ...data,
    })
  )
  mocks.prisma.glossaryTerm.updateMany.mockResolvedValue({ count: 1 })
  mocks.prisma.glossaryTerm.findUniqueOrThrow.mockResolvedValue({
    ...baseTermRow,
    revision: 2,
    status: 'agreed',
  })
  mocks.prisma.glossaryTermRevision.create.mockResolvedValue({})
  mocks.effectiveModules.mockResolvedValue({
    data: ['documentation', 'projects'],
    error: null,
  })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [SERVICE_TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verifySessionToken,
      resolveSessionAccess: mocks.resolveSessionAccess,
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.verifySessionToken.mockImplementation(async (token: string) =>
    token === PERSON_TOKEN
      ? { userId: 'usr_verified', organizationId: ORG, realm: 'enterprise' }
      : null
  )
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_verified',
      organizationId: ORG,
      modules: ['documentation', 'projects'],
      permissions: ['docs.view', 'docs.maintain'],
    },
  })
  mocks.verifyDelegationToken.mockImplementation(
    async (organizationId: string, token: string) =>
      organizationId === ORG && token === WORKER_TOKEN
        ? {
            data: {
              tokenId: 'dtok_1',
              executionId: 'agex_worker_1',
              runId: 'run_1',
              projectId: PROJECT,
              issueIds: ['iss_1'],
              scopeRole: 'worker',
              capabilities: [
                'projects.read',
                'software.read',
                'software_change.propose',
                'documentation.read',
              ],
            },
            error: null,
          }
        : { data: null, error: { code: 'projects/unauthorized' } }
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
  setProvidersForTest()
})

const stmtBase = `/v1/organizations/${ORG}/projects/${PROJECT}/statements`
const exBase = `/v1/organizations/${ORG}/projects/${PROJECT}/examples`
const changeBase = `/v1/organizations/${ORG}/projects/${PROJECT}/behaviour-changes`
const termBase = `/v1/organizations/${ORG}/glossary-terms`

describe('knowledge restricted-person rule over HTTP', () => {
  it('refuses a service key on agreed, rejected, reviewed and confirmed, even with a forged x-actor-user-id header', async () => {
    const app = buildApp()
    const headers = {
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-user-id': 'usr_forged',
    }

    const createAgreed = await request(app)
      .post(stmtBase)
      .set(headers)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Late fee',
        statement: 'A late fee is 2 percent.',
        intent: 'agreed',
      })
    expect(createAgreed.status).toBe(403)
    expect(createAgreed.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const createRejected = await request(app)
      .post(stmtBase)
      .set(headers)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Late fee',
        statement: 'A late fee is 2 percent.',
        intent: 'rejected',
      })
    expect(createRejected.status).toBe(403)
    expect(createRejected.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    // Presenting both a service token and a verified person bearer stays on the service path and is refused.
    const dualAuth = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({
        'x-876-service-token': SERVICE_TOKEN,
        authorization: `Bearer ${PERSON_TOKEN}`,
      })
      .send({ expectedRevision: 1, intent: 'agreed' })
    expect(dualAuth.status).toBe(403)
    expect(dualAuth.body.error?.code).toBe('projects/knowledge-person-required')

    const patchAgreed = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(headers)
      .send({ expectedRevision: 1, intent: 'agreed' })
    expect(patchAgreed.status).toBe(403)
    expect(patchAgreed.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const patchRejected = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(headers)
      .send({ expectedRevision: 1, intent: 'rejected' })
    expect(patchRejected.status).toBe(403)
    expect(patchRejected.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const patchReviewed = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(headers)
      .send({ expectedRevision: 1, reviewed: true })
    expect(patchReviewed.status).toBe(403)
    expect(patchReviewed.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const confirmExample = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set(headers)
      .send({ expectedRevision: 1, confirmed: true })
    expect(confirmExample.status).toBe(403)
    expect(confirmExample.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const reviewChange = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(headers)
      .send({ reviewed: true })
    expect(reviewChange.status).toBe(403)
    expect(reviewChange.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const surprisedChange = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(headers)
      .send({ surprised: true })
    expect(surprisedChange.status).toBe(403)
    expect(surprisedChange.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    // Non-person cannot overturn a rejected or agreed statement back to proposed.
    mocks.prisma.softwareStatement.findFirst.mockResolvedValueOnce({
      ...baseStatementRow,
      intent: 'rejected',
      answeredByUserId: 'usr_verified',
      answeredAt: NOW,
    })
    const overturnRejected = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(headers)
      .send({ expectedRevision: 1, intent: 'proposed' })
    expect(overturnRejected.status).toBe(403)
    expect(overturnRejected.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const unconfirmExample = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set(headers)
      .send({ expectedRevision: 1, confirmed: false })
    expect(unconfirmExample.status).toBe(403)
    expect(unconfirmExample.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    const agreeTerm = await request(app)
      .post(termBase)
      .set(headers)
      .send({
        project: PROJECT,
        term: 'Credit note',
        definition: 'Reduces an issued invoice.',
        status: 'agreed',
      })
    expect(agreeTerm.status).toBe(403)
    expect(agreeTerm.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    // Still allows the service key to propose/observe without person actions.
    const propose = await request(app)
      .post(stmtBase)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Late fee',
        statement: 'A late fee is 2 percent.',
        intent: 'proposed',
        observed: 'matches',
      })
    expect(propose.status).toBe(201)
    expect(mocks.prisma.softwareStatement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdByUserId: null,
          answeredByUserId: null,
        }),
      })
    )
  })

  it('refuses a worker token on agreed, rejected, reviewed and confirmed (with or without forged actor), while allowing scoped proposals', async () => {
    const app = buildApp()
    const workerHeaders = {
      authorization: `Bearer ${WORKER_TOKEN}`,
      'x-actor-user-id': 'usr_forged',
    }

    // Worker can propose in its granted project and records executionId, never forged userId.
    const proposed = await request(app)
      .post(stmtBase)
      .set(workerHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Late fee',
        statement: 'Observed 2 percent fee.',
        intent: 'proposed',
        observed: 'matches',
      })
    expect(proposed.status).toBe(201)
    expect(mocks.prisma.softwareStatement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdByUserId: null,
          createdByExecutionId: 'agex_worker_1',
        }),
      })
    )

    // Worker cannot access another project.
    const otherProject = await request(app)
      .post(`/v1/organizations/${ORG}/projects/${OTHER_PROJECT}/statements`)
      .set(workerHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Other',
        statement: 'Other project.',
      })
    expect(otherProject.status).toBe(403)
    expect(otherProject.body.error?.code).toBe('projects/forbidden')

    // Worker is refused on all person-only transitions.
    for (const [method, url, body] of [
      [
        'post',
        stmtBase,
        {
          entity: 'late-fees',
          kind: 'rule',
          title: 'Late fee',
          statement: 'A late fee is 2 percent.',
          intent: 'agreed',
        },
      ],
      [
        'post',
        stmtBase,
        {
          entity: 'late-fees',
          kind: 'rule',
          title: 'Late fee',
          statement: 'A late fee is 2 percent.',
          intent: 'rejected',
        },
      ],
      [
        'patch',
        `${stmtBase}/${STATEMENT}`,
        { expectedRevision: 1, intent: 'agreed' },
      ],
      [
        'patch',
        `${stmtBase}/${STATEMENT}`,
        { expectedRevision: 1, intent: 'rejected' },
      ],
      [
        'patch',
        `${stmtBase}/${STATEMENT}`,
        { expectedRevision: 1, reviewed: true },
      ],
      [
        'patch',
        `${stmtBase}/${STATEMENT}`,
        { expectedRevision: 1, reviewed: false },
      ],
      [
        'patch',
        `${exBase}/${EXAMPLE}`,
        { expectedRevision: 1, confirmed: true },
      ],
      ['patch', `${changeBase}/${CHANGE}`, { reviewed: true }],
      ['patch', `${changeBase}/${CHANGE}`, { surprised: true }],
      [
        'post',
        termBase,
        {
          project: PROJECT,
          term: 'Credit note',
          definition: 'Reduces an issued invoice.',
          status: 'agreed',
        },
      ],
      [
        'patch',
        `${termBase}/${TERM}`,
        { expectedRevision: 1, status: 'agreed' },
      ],
    ] as const) {
      const response = await request(app)[method](url).set(workerHeaders).send(body)
      expect(response.status, `${method} ${url} ${JSON.stringify(body)}`).toBe(403)
      expect(response.body.error?.code).toBe(
        'projects/knowledge-person-required'
      )
    }

    // Worker cannot read a glossary term owned by another project.
    mocks.prisma.glossaryTerm.findFirst.mockResolvedValueOnce({
      ...baseTermRow,
      projectId: OTHER_PROJECT,
    })
    const otherProjectTerm = await request(app)
      .get(`${termBase}/${TERM}`)
      .set(workerHeaders)
    expect(otherProjectTerm.status).toBe(403)
    expect(otherProjectTerm.body.error?.code).toBe('projects/forbidden')
  })

  it('rejects forged actor fields in request bodies and forged bearer tokens', async () => {
    const app = buildApp()
    const forgedCreateStatement = await request(app)
      .post(stmtBase)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Late fee',
        statement: 'A late fee is 2 percent.',
        answeredByUserId: 'usr_forged',
      })
    expect(forgedCreateStatement.status).toBe(400)

    const forgedBody = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        expectedRevision: 1,
        answeredByUserId: 'usr_forged',
        reviewedByUserId: 'usr_forged',
      })
    expect(forgedBody.status).toBe(400)

    const forgedExampleBody = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        expectedRevision: 1,
        confirmedByUserId: 'usr_forged',
      })
    expect(forgedExampleBody.status).toBe(400)

    const forgedCreateExample = await request(app)
      .post(exBase)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        entity: 'late-fees',
        title: 'Ex',
        given: 'g',
        when: 'w',
        then: 't',
        confirmed: true,
      })
    expect(forgedCreateExample.status).toBe(400)

    const forgedChangeBody = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        reviewedByUserId: 'usr_forged',
      })
    expect(forgedChangeBody.status).toBe(400)

    const forgedTermBody = await request(app)
      .post(termBase)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        project: PROJECT,
        term: 'Invoice',
        definition: 'A request for payment.',
        createdByUserId: 'usr_forged',
      })
    expect(forgedTermBody.status).toBe(400)

    const forgedBearer = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({ authorization: 'Bearer forged-not-real-session' })
      .send({ expectedRevision: 1, intent: 'agreed' })
    expect(forgedBearer.status).toBe(401)
    expect(forgedBearer.body.error?.code).toBe('projects/unauthorized')

    mocks.verifySessionToken.mockResolvedValueOnce({
      userId: 'usr_other_org',
      organizationId: 'org_other',
      realm: 'enterprise',
    })
    const wrongOrgSession = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({ authorization: 'Bearer other-org-session' })
      .send({ expectedRevision: 1, intent: 'agreed' })
    expect(wrongOrgSession.status).toBe(403)
    expect(wrongOrgSession.body.error?.code).toBe('projects/forbidden')
  })

  it('allows a server-verified person session on agreed, reviewed, confirmed and ignores spoofed x-actor-user-id', async () => {
    const app = buildApp()
    const headers = {
      authorization: `Bearer ${PERSON_TOKEN}`,
      'x-actor-user-id': 'usr_spoofed',
    }

    const agreed = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(headers)
      .send({ expectedRevision: 1, intent: 'agreed', reviewed: true })
    expect(agreed.status).toBe(200)
    expect(mocks.prisma.softwareStatement.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          intent: 'agreed',
          answeredByUserId: 'usr_verified',
          reviewedByUserId: 'usr_verified',
        }),
      })
    )

    const confirmed = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set(headers)
      .send({ expectedRevision: 1, confirmed: true })
    expect(confirmed.status).toBe(200)
    expect(mocks.prisma.softwareExample.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          confirmedByUserId: 'usr_verified',
        }),
      })
    )

    const reviewedChange = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(headers)
      .send({ reviewed: true })
    expect(reviewedChange.status).toBe(200)
    expect(mocks.prisma.behaviourChange.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reviewedByUserId: 'usr_verified',
        }),
      })
    )

    const agreedTerm = await request(app)
      .patch(`${termBase}/${TERM}`)
      .set(headers)
      .send({ expectedRevision: 1, status: 'agreed' })
    expect(agreedTerm.status).toBe(200)
  })
})
