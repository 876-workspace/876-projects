import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Prisma } from '../../db/generated/prisma/client.js'
import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { completeProjectAccessPrisma } from '../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  effectiveModules: vi.fn(),
  verifyDelegationToken: vi.fn(),
  recordAuthenticatedExecutionActivity: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  resolveTeamFlags: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    organizationModule: { findMany: vi.fn() },
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    projectRepository: { findFirst: vi.fn(), findMany: vi.fn() },
    repository: { findFirst: vi.fn() },
    issue: { findFirst: vi.fn(), findMany: vi.fn() },
    decision: { findFirst: vi.fn(), findMany: vi.fn() },
    decisionReference: { findMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn(), findMany: vi.fn() },
    softwareEntityRelation: { findMany: vi.fn() },
    softwareEntityLink: { findMany: vi.fn() },
    docsPage: { findMany: vi.fn() },
    softwareStatement: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    softwareStatementRevision: { create: vi.fn() },
    softwareExample: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    softwareSetting: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    lifecycleState: { findMany: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
    lifecycleTransition: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    behaviourChange: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    glossaryTerm: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    glossaryTermRevision: { create: vi.fn() },
    knowledgeSource: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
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
vi.mock('../teams/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../teams/index.js')>()),
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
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
import { createSoftwareRouter } from './software.routes.js'

const ORG = 'org_1'
const TENANT = 'ten_1'
const PROJECT = 'prj_1'
const OTHER_PROJECT = 'prj_2'
const PRIVATE_PROJECT = 'prj_private'
const ENTITY = 'swent_1'
const STATEMENT = 'swstmt_1'
const EXAMPLE = 'swex_1'
const CHANGE = 'bchg_1'
const TERM = 'glos_1'
const SOURCE = 'ksrc_1'
const REPO_1 = 'repo_1'
const REPO_PRIVATE = 'repo_private'
const SERVICE_TOKEN = 'scoped-service-token'
const WORKER_TOKEN = 'pjdt_worker_secret'
const ORCH_TOKEN = 'pjdt_orch_secret'
const PERSON_TOKEN = 'verified-person-session'
const NOW = 1792199000n

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/software-entities',
    createSoftwareRouter()
  )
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
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) => (tenantId === TENANT ? ORG : null),
  })
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
  )
  mocks.resolveTenant.mockResolvedValue({ id: TENANT, organizationId: ORG })
  mocks.resolveProject.mockImplementation(
    async (_tenantId: string, ref: string) =>
      ref === PROJECT || ref === OTHER_PROJECT || ref === PRIVATE_PROJECT
        ? {
            id: ref,
            key: ref.toUpperCase(),
            visibility: ref === PRIVATE_PROJECT ? 'private' : 'organization',
          }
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
      visibility: where.id === PRIVATE_PROJECT ? 'private' : 'organization',
    })
  )
  mocks.prisma.organizationModule.findMany.mockResolvedValue([
    { isEnabled: true },
  ])
  mocks.prisma.project.findMany.mockResolvedValue([
    { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
    { id: OTHER_PROJECT, tenantId: TENANT, visibility: 'organization' },
    { id: PRIVATE_PROJECT, tenantId: TENANT, visibility: 'private' },
  ])
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.projectMember.findMany.mockResolvedValue([])
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
  mocks.prisma.projectRepository.findFirst.mockResolvedValue(null)
  mocks.prisma.projectRepository.findMany.mockResolvedValue([
    {
      id: 'prepo_1',
      tenantId: TENANT,
      projectId: PROJECT,
      repositoryId: REPO_1,
      rootPath: '',
      project: { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
    },
  ])
  mocks.prisma.repository.findFirst.mockImplementation(
    async ({ where }: { where: { id: string } }) =>
      where.id === REPO_1 || where.id === REPO_PRIVATE ? { id: where.id } : null
  )
  mocks.prisma.issue.findFirst.mockResolvedValue(null)
  mocks.prisma.issue.findMany.mockResolvedValue([])
  mocks.prisma.decision.findFirst.mockResolvedValue(null)
  mocks.prisma.decision.findMany.mockResolvedValue([])
  mocks.prisma.decisionReference.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
    id: ENTITY,
    key: 'late-fees',
    name: 'Late fees',
    kind: 'business-rule',
  })
  mocks.prisma.softwareEntity.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntityRelation.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntityLink.findMany.mockResolvedValue([])
  mocks.prisma.docsPage.findMany.mockResolvedValue([])
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.activityEvent.create.mockResolvedValue({})
  mocks.prisma.softwareStatement.findFirst.mockResolvedValue(baseStatementRow)
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.groupBy.mockResolvedValue([])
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
  mocks.prisma.softwareExample.findMany.mockResolvedValue([])
  mocks.prisma.softwareExample.updateMany.mockResolvedValue({ count: 1 })
  mocks.prisma.softwareExample.findUniqueOrThrow.mockResolvedValue({
    ...baseExampleRow,
    revision: 2,
    confirmedByUserId: 'usr_verified',
    confirmedAt: NOW,
  })
  mocks.prisma.softwareSetting.findFirst.mockResolvedValue(null)
  mocks.prisma.softwareSetting.findUnique.mockResolvedValue(null)
  mocks.prisma.softwareSetting.findMany.mockResolvedValue([])
  mocks.prisma.softwareSetting.updateMany.mockResolvedValue({ count: 1 })
  mocks.prisma.softwareSetting.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'swset_1',
      tenantId: TENANT,
      projectId: PROJECT,
      entityId: ENTITY,
      scope: 'organization',
      valueType: 'boolean',
      defaultValue: null,
      allowedValues: null,
      owningService: null,
      storageLocation: null,
      precedence: [],
      readPermission: null,
      changePermission: null,
      effectOnExisting: 'none',
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      ...data,
    })
  )
  mocks.prisma.softwareSetting.findUniqueOrThrow.mockResolvedValue({
    id: 'swset_1',
    tenantId: TENANT,
    projectId: PROJECT,
    entityId: ENTITY,
    scope: 'organization',
    valueType: 'boolean',
    defaultValue: null,
    allowedValues: null,
    owningService: null,
    storageLocation: null,
    precedence: [],
    readPermission: null,
    changePermission: null,
    effectOnExisting: 'none',
    revision: 2,
    createdAt: NOW,
    updatedAt: NOW,
  })
  mocks.prisma.lifecycleState.findMany.mockResolvedValue([])
  mocks.prisma.lifecycleState.deleteMany.mockResolvedValue({ count: 0 })
  mocks.prisma.lifecycleState.create.mockResolvedValue({})
  mocks.prisma.lifecycleTransition.findMany.mockResolvedValue([])
  mocks.prisma.lifecycleTransition.deleteMany.mockResolvedValue({ count: 0 })
  mocks.prisma.lifecycleTransition.create.mockResolvedValue({})
  mocks.prisma.behaviourChange.findFirst.mockResolvedValue(baseChangeRow)
  mocks.prisma.behaviourChange.findMany.mockResolvedValue([])
  mocks.prisma.behaviourChange.update.mockResolvedValue({
    ...baseChangeRow,
    reviewedByUserId: 'usr_verified',
    reviewedAt: NOW,
    needsReview: false,
  })
  mocks.prisma.glossaryTerm.findFirst.mockResolvedValue(baseTermRow)
  mocks.prisma.glossaryTerm.findMany.mockResolvedValue([])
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
  mocks.prisma.knowledgeSource.findFirst.mockResolvedValue({
    id: SOURCE,
    tenantId: TENANT,
    repositoryId: REPO_1,
    path: 'docs/adr/001.md',
    kind: 'adr',
    recordType: null,
    recordId: null,
    contentHash: 'sha256:abc',
    commit: null,
    state: 'current',
    lastSeenAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  })
  mocks.prisma.knowledgeSource.findUnique.mockResolvedValue(null)
  mocks.prisma.knowledgeSource.findMany.mockResolvedValue([])
  mocks.prisma.knowledgeSource.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      id: SOURCE,
      tenantId: TENANT,
      repositoryId: REPO_1,
      path: 'docs/adr/001.md',
      kind: 'adr',
      recordType: null,
      recordId: null,
      contentHash: 'sha256:abc',
      commit: null,
      state: 'current',
      lastSeenAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      ...data,
    })
  )
  mocks.resolveTeamFlags.mockResolvedValue(new Set())
  mocks.loadCoreTeamPeople.mockResolvedValue([
    {
      userId: 'usr_verified',
      membershipId: 'mem_verified',
      organizationRole: 'staff',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
    },
  ])
  mocks.canReadTeamIssue.mockResolvedValue(true)
  mocks.canEditTeamIssue.mockResolvedValue(true)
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
      loadCoreTeamPeople: mocks.loadCoreTeamPeople,
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
    flags: {
      ...providers.flags,
      resolveTeamFlags: mocks.resolveTeamFlags,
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
      permissions: ['projects.view', 'docs.maintain'],
    },
  })
  mocks.verifyDelegationToken.mockImplementation(
    async (organizationId: string, token: string) => {
      if (organizationId === ORG && token === WORKER_TOKEN) {
        return {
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
      }
      if (organizationId === ORG && token === ORCH_TOKEN) {
        return {
          data: {
            tokenId: 'dtok_orch',
            executionId: 'agex_orch_1',
            runId: 'run_1',
            projectId: PROJECT,
            issueIds: ['iss_1'],
            scopeRole: 'orchestrator',
            capabilities: [
              'projects.read',
              'software.read',
              'software_change.propose',
              'software.manage',
              'documentation.read',
            ],
          },
          error: null,
        }
      }
      return { data: null, error: { code: 'projects/unauthorized' } }
    }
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

    const createAgreed = await request(app).post(stmtBase).set(headers).send({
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

    const createRejected = await request(app).post(stmtBase).set(headers).send({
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

    const agreeTerm = await request(app).post(termBase).set(headers).send({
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
    const proposed = await request(app).post(stmtBase).set(workerHeaders).send({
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
      const response = await request(app)
        [method](url)
        .set(workerHeaders)
        .send(body)
      expect(response.status, `${method} ${url} ${JSON.stringify(body)}`).toBe(
        403
      )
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

  it('enforces user permissions, private-project non-member 404, and viewer write 403 across all new routes (Blocker 1)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const understandingUrl = `/v1/organizations/${ORG}/projects/${PROJECT}/software-entities/late-fees/understanding`
    const privateStmtBase = `/v1/organizations/${ORG}/projects/${PRIVATE_PROJECT}/statements`
    const privateUnderstanding = `/v1/organizations/${ORG}/projects/${PRIVATE_PROJECT}/software-entities/late-fees/understanding`

    // 1. Signed-in user with permissions: [] is denied on reads AND writes.
    mocks.resolveSessionAccess.mockResolvedValueOnce({
      status: 'ok',
      access: {
        userId: 'usr_verified',
        organizationId: ORG,
        modules: ['documentation', 'projects'],
        permissions: [],
      },
    })
    expect((await request(app).get(stmtBase).set(personHeaders)).status).toBe(
      403
    )

    mocks.resolveSessionAccess.mockResolvedValueOnce({
      status: 'ok',
      access: {
        userId: 'usr_verified',
        organizationId: ORG,
        modules: ['documentation', 'projects'],
        permissions: [],
      },
    })
    expect(
      (await request(app).get(understandingUrl).set(personHeaders)).status
    ).toBe(403)

    mocks.resolveSessionAccess.mockResolvedValueOnce({
      status: 'ok',
      access: {
        userId: 'usr_verified',
        organizationId: ORG,
        modules: ['documentation', 'projects'],
        permissions: [],
      },
    })
    expect(
      (
        await request(app)
          .patch(`${stmtBase}/${STATEMENT}`)
          .set(personHeaders)
          .send({ expectedRevision: 1, intent: 'agreed' })
      ).status
    ).toBe(403)

    // 2. User with projects.view only can read, but cannot write.
    mocks.resolveSessionAccess.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'usr_verified',
        organizationId: ORG,
        modules: ['documentation', 'projects'],
        permissions: ['projects.view'],
      },
    })
    expect((await request(app).get(stmtBase).set(personHeaders)).status).toBe(
      200
    )
    expect(
      (await request(app).get(understandingUrl).set(personHeaders)).status
    ).toBe(200)
    expect(
      (
        await request(app).post(stmtBase).set(personHeaders).send({
          entity: 'late-fees',
          kind: 'rule',
          title: 'Late fee',
          statement: 'A late fee is 2 percent.',
        })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .patch(`${changeBase}/${CHANGE}`)
          .set(personHeaders)
          .send({ reviewed: true })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .post(termBase)
          .set(personHeaders)
          .send({ term: 'Fee', definition: 'A charge.' })
      ).status
    ).toBe(403)

    // 3. Maintainer who is a non-member of a private project gets 404 on BOTH read and write.
    mocks.resolveSessionAccess.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'usr_verified',
        organizationId: ORG,
        modules: ['documentation', 'projects'],
        permissions: ['projects.view', 'docs.maintain'],
      },
    })
    mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
    mocks.prisma.projectMember.findMany.mockResolvedValue([])
    expect(
      (await request(app).get(privateStmtBase).set(personHeaders)).status
    ).toBe(404)
    expect(
      (await request(app).get(privateUnderstanding).set(personHeaders)).status
    ).toBe(404)
    expect(
      (
        await request(app).post(privateStmtBase).set(personHeaders).send({
          entity: 'late-fees',
          kind: 'rule',
          title: 'Secret',
          statement: 'Cannot write as non-member.',
        })
      ).status
    ).toBe(404)

    // 4. Maintainer whose ProjectMember role is 'viewer' can read the private project,
    //    but is refused 403 on writes across statements, examples, behaviour-changes, glossary, knowledge-sources.
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'prjmem_viewer',
      role: 'viewer',
    })
    mocks.prisma.projectMember.findMany.mockResolvedValue([
      { projectId: PROJECT, role: 'viewer' },
      { projectId: PRIVATE_PROJECT, role: 'viewer' },
    ])
    expect(
      (await request(app).get(privateStmtBase).set(personHeaders)).status
    ).toBe(200)
    expect(
      (await request(app).get(privateUnderstanding).set(personHeaders)).status
    ).toBe(200)
    const viewerStmtWrite = await request(app)
      .post(privateStmtBase)
      .set(personHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Viewer edit',
        statement: 'Should fail.',
      })
    expect(viewerStmtWrite.status).toBe(403)
    expect(viewerStmtWrite.body.error?.code).toBe('projects/forbidden')

    const viewerPatch = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, intent: 'agreed' })
    expect(viewerPatch.status).toBe(403)

    const viewerExample = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, confirmed: true })
    expect(viewerExample.status).toBe(403)

    const viewerChange = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(personHeaders)
      .send({ reviewed: true })
    expect(viewerChange.status).toBe(403)

    const viewerTerm = await request(app)
      .patch(`${termBase}/${TERM}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, status: 'agreed' })
    expect(viewerTerm.status).toBe(403)

    const viewerSource = await request(app)
      .put(`/v1/organizations/${ORG}/knowledge-sources`)
      .set(personHeaders)
      .send({
        repositoryId: REPO_1,
        path: 'docs/adr/001.md',
        kind: 'adr',
        contentHash: 'sha256:abc',
      })
    expect(viewerSource.status).toBe(403)

    // 5. Maintainer with role 'member' on private project can write.
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'prjmem_member',
      role: 'member',
    })
    mocks.prisma.projectMember.findMany.mockResolvedValue([
      { projectId: PRIVATE_PROJECT, role: 'member' },
    ])
    const memberWrite = await request(app)
      .post(privateStmtBase)
      .set(personHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Member rule',
        statement: 'Allowed.',
      })
    expect(memberWrite.status).toBe(201)
  })

  it('blocks cross-project Issue/Decision links and filters hidden projects in entityUnderstanding (Blocker 2)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    // Issue lookup must include projectId: PROJECT; returning null simulates an issue in private Project B.
    mocks.prisma.issue.findFirst.mockResolvedValue(null)
    const crossIssueStmt = await request(app)
      .post(stmtBase)
      .set(personHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Differs',
        statement: 'Code differs.',
        observed: 'differs',
        issueId: 'iss_private_b',
      })
    expect(crossIssueStmt.status).toBe(404)
    expect(crossIssueStmt.body.error?.code).toBe('projects/issue-not-found')
    expect(mocks.prisma.issue.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'iss_private_b',
          tenantId: TENANT,
          projectId: PROJECT,
        }),
      })
    )

    // Same projectId check on BehaviourChange issueId link.
    const crossIssueChange = await request(app)
      .post(changeBase)
      .set(personHeaders)
      .send({
        category: 'changed',
        summary: 'Probe private issue',
        issueId: 'iss_private_b',
      })
    expect(crossIssueChange.status).toBe(404)
    expect(mocks.prisma.issue.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'iss_private_b',
          tenantId: TENANT,
          projectId: PROJECT,
        }),
      })
    )

    // Decision lookup scopes to current project (or org-wide null for non-workers).
    mocks.prisma.decision.findFirst.mockResolvedValue(null)
    const crossDecStmt = await request(app)
      .post(stmtBase)
      .set(personHeaders)
      .send({
        entity: 'late-fees',
        kind: 'rule',
        title: 'Linked',
        statement: 'Linked to private decision.',
        decisionId: 'dec_private_b',
      })
    expect(crossDecStmt.status).toBe(404)
    expect(mocks.prisma.decision.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'dec_private_b',
          tenantId: TENANT,
          OR: [{ projectId: PROJECT }, { projectId: null }],
        }),
      })
    )

    // entityUnderstanding filters out hiddenProjectIds on decisions, issues, and relations.
    mocks.prisma.project.findMany.mockResolvedValue([
      { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
      { id: PRIVATE_PROJECT, tenantId: TENANT, visibility: 'private' },
    ])
    mocks.prisma.decisionReference.findMany.mockResolvedValueOnce([
      { decisionId: 'dec_private_b' },
    ])
    mocks.prisma.softwareEntityLink.findMany.mockResolvedValueOnce([
      { subjectId: 'iss_private_b' },
    ])
    const understandingRes = await request(app)
      .get(
        `/v1/organizations/${ORG}/projects/${PROJECT}/software-entities/late-fees/understanding`
      )
      .set(personHeaders)
    expect(understandingRes.status).toBe(200)
    expect(mocks.prisma.decision.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { projectId: null },
            { projectId: { notIn: [PRIVATE_PROJECT] } },
          ],
        }),
      })
    )
    expect(mocks.prisma.issue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { projectId: null },
            { projectId: { notIn: [PRIVATE_PROJECT] } },
          ],
        }),
      })
    )

    // Worker token on entityUnderstanding restricts relations, decisions, and issues strictly to grant.projectId.
    mocks.prisma.decisionReference.findMany.mockResolvedValueOnce([
      { decisionId: 'dec_other' },
    ])
    mocks.prisma.softwareEntityLink.findMany.mockResolvedValueOnce([
      { subjectId: 'iss_other' },
    ])
    const workerUnderstanding = await request(app)
      .get(
        `/v1/organizations/${ORG}/projects/${PROJECT}/software-entities/late-fees/understanding`
      )
      .set({ authorization: `Bearer ${WORKER_TOKEN}` })
    expect(workerUnderstanding.status).toBe(200)
    expect(mocks.prisma.softwareEntityRelation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          toEntity: { projectId: PROJECT },
        }),
      })
    )
    expect(mocks.prisma.decision.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId: PROJECT }),
      })
    )
    expect(mocks.prisma.issue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId: PROJECT }),
      })
    )
  })

  it('enforces worker and private-project scoping on Glossary and Knowledge Sources (Blocker 3)', async () => {
    const app = buildApp()
    const workerHeaders = { authorization: `Bearer ${WORKER_TOKEN}` }
    const orchHeaders = { authorization: `Bearer ${ORCH_TOKEN}` }
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const sourceBase = `/v1/organizations/${ORG}/knowledge-sources`

    // Worker cannot list all org glossary terms without ?project or ?shared=true.
    const unscopedWorkerTerms = await request(app)
      .get(termBase)
      .set(workerHeaders)
    expect(unscopedWorkerTerms.status).toBe(403)

    // Worker CAN list ?shared=true.
    const sharedWorkerTerms = await request(app)
      .get(`${termBase}?shared=true`)
      .set(workerHeaders)
    expect(sharedWorkerTerms.status).toBe(200)

    // Worker cannot list/get KnowledgeSources for a repository outside its granted project.
    mocks.prisma.projectRepository.findFirst.mockResolvedValue(null)
    expect(
      (
        await request(app)
          .get(`${sourceBase}?repository=${REPO_PRIVATE}`)
          .set(workerHeaders)
      ).status
    ).toBe(403)
    mocks.prisma.projectRepository.findMany.mockResolvedValueOnce([])
    expect(
      (await request(app).get(`${sourceBase}/${SOURCE}`).set(workerHeaders))
        .status
    ).toBe(403)

    // Delegated orchestrator cannot PUT a KnowledgeSource in a repository not linked to grant.projectId.
    mocks.prisma.projectRepository.findMany.mockResolvedValueOnce([])
    const foreignOrchSource = await request(app)
      .put(sourceBase)
      .set(orchHeaders)
      .send({
        repositoryId: REPO_PRIVATE,
        path: 'docs/adr/002.md',
        kind: 'adr',
        contentHash: 'sha256:def',
      })
    expect(foreignOrchSource.status).toBe(403)

    // Non-member person cannot read or overwrite a KnowledgeSource in a private project's repository.
    mocks.prisma.projectRepository.findMany.mockResolvedValue([
      {
        id: 'prepo_priv',
        tenantId: TENANT,
        projectId: PRIVATE_PROJECT,
        repositoryId: REPO_PRIVATE,
        rootPath: '',
        project: {
          id: PRIVATE_PROJECT,
          tenantId: TENANT,
          visibility: 'private',
        },
      },
    ])
    mocks.prisma.knowledgeSource.findFirst.mockResolvedValueOnce({
      id: 'ksrc_priv',
      tenantId: TENANT,
      repositoryId: REPO_PRIVATE,
      path: 'docs/secret.md',
      kind: 'adr',
      recordType: null,
      recordId: null,
      contentHash: 'sha256:sec',
      commit: null,
      state: 'current',
      lastSeenAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    })
    mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
    mocks.prisma.projectMember.findMany.mockResolvedValue([])
    expect(
      (await request(app).get(`${sourceBase}/ksrc_priv`).set(personHeaders))
        .status
    ).toBe(404)
    expect(
      (
        await request(app).put(sourceBase).set(personHeaders).send({
          repositoryId: REPO_PRIVATE,
          path: 'docs/secret.md',
          kind: 'adr',
          contentHash: 'sha256:sec',
        })
      ).status
    ).toBe(400)
  })

  it('rejects foreign or hidden cursors without passing cursor to Prisma on all 7 list endpoints (Finding 8)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    mocks.prisma.softwareStatement.findFirst.mockResolvedValue(null)
    mocks.prisma.softwareExample.findFirst.mockResolvedValue(null)
    mocks.prisma.softwareSetting.findFirst.mockResolvedValue(null)
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue(null)
    mocks.prisma.behaviourChange.findFirst.mockResolvedValue(null)
    mocks.prisma.glossaryTerm.findFirst.mockResolvedValue(null)
    mocks.prisma.knowledgeSource.findFirst.mockResolvedValue(null)

    const endpoints = [
      `${stmtBase}?starting_after=swstmt_foreign`,
      `${exBase}?starting_after=swex_foreign`,
      `/v1/organizations/${ORG}/projects/${PROJECT}/settings?starting_after=swset_foreign`,
      `/v1/organizations/${ORG}/projects/${PROJECT}/lifecycles?starting_after=swent_foreign`,
      `${changeBase}?starting_after=bchg_foreign`,
      `${termBase}?starting_after=glos_foreign`,
      `/v1/organizations/${ORG}/knowledge-sources?starting_after=ksrc_foreign`,
    ]
    for (const url of endpoints) {
      const res = await request(app).get(url).set(personHeaders)
      expect(res.status, url).toBe(200)
      expect(res.body.data.data, url).toEqual([])
      expect(res.body.data.has_more, url).toBe(false)
    }
    expect(mocks.prisma.softwareStatement.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.softwareExample.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.softwareSetting.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.softwareEntity.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.behaviourChange.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.glossaryTerm.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.knowledgeSource.findMany).not.toHaveBeenCalled()
  })

  it('prevents revision-insert race, clears setting JSON nulls, and blocks agent editing confirmed examples (Finding 9)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const workerHeaders = { authorization: `Bearer ${WORKER_TOKEN}` }

    // 1. Concurrent PATCH conflict on updateStatement claims row before creating revision -> 409, no revision row.
    mocks.prisma.softwareStatement.updateMany.mockResolvedValueOnce({
      count: 0,
    })
    const stmtConflict = await request(app)
      .patch(`${stmtBase}/${STATEMENT}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, title: 'Race' })
    expect(stmtConflict.status).toBe(409)
    expect(stmtConflict.body.error?.code).toBe('projects/knowledge-conflict')
    expect(mocks.prisma.softwareStatementRevision.create).not.toHaveBeenCalled()

    // 2. Concurrent PATCH conflict on updateTerm claims row before creating revision -> 409, no revision row.
    mocks.prisma.glossaryTerm.updateMany.mockResolvedValueOnce({ count: 0 })
    const termConflict = await request(app)
      .patch(`${termBase}/${TERM}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, definition: 'Race' })
    expect(termConflict.status).toBe(409)
    expect(termConflict.body.error?.code).toBe('projects/knowledge-conflict')
    expect(mocks.prisma.glossaryTermRevision.create).not.toHaveBeenCalled()

    // 3. upsertSetting checks revision atomically in updateMany and uses Prisma.DbNull for null JSON fields.
    mocks.prisma.softwareEntity.findFirst.mockResolvedValueOnce({
      id: ENTITY,
      key: 'late-fee-enabled',
      name: 'Late fee enabled',
      kind: 'setting',
    })
    mocks.prisma.softwareSetting.findUnique.mockResolvedValueOnce({
      id: 'swset_1',
      tenantId: TENANT,
      projectId: PROJECT,
      entityId: ENTITY,
      scope: 'organization',
      valueType: 'boolean',
      defaultValue: true,
      allowedValues: [true, false],
      owningService: null,
      storageLocation: null,
      precedence: [],
      readPermission: null,
      changePermission: null,
      effectOnExisting: 'none',
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
    })
    const clearSetting = await request(app)
      .put(`/v1/organizations/${ORG}/projects/${PROJECT}/settings`)
      .set(personHeaders)
      .send({
        entity: 'late-fee-enabled',
        valueType: 'boolean',
        defaultValue: null,
        allowedValues: null,
        expectedRevision: 1,
      })
    expect(clearSetting.status).toBe(200)
    expect(mocks.prisma.softwareSetting.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'swset_1', revision: 1 },
        data: expect.objectContaining({
          defaultValue: Prisma.DbNull,
          allowedValues: Prisma.DbNull,
          revision: 2,
        }),
      })
    )

    // 4. Agent cannot edit a person-confirmed example.
    mocks.prisma.softwareExample.findFirst.mockResolvedValueOnce({
      ...baseExampleRow,
      confirmedByUserId: 'usr_verified',
      confirmedAt: NOW,
    })
    const agentEditConfirmed = await request(app)
      .patch(`${exBase}/${EXAMPLE}`)
      .set(workerHeaders)
      .send({ expectedRevision: 1, title: 'Agent tamper' })
    expect(agentEditConfirmed.status).toBe(403)
    expect(agentEditConfirmed.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )
    expect(mocks.prisma.softwareExample.updateMany).not.toHaveBeenCalled()
  })

  it('passes service keys without an actor and delegated workers through Team middlewares when enforcement is ON, while still checking persons (Blocker 1)', async () => {
    const app = buildApp()
    const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }
    const workerHeaders = { authorization: `Bearer ${WORKER_TOKEN}` }
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const understandingUrl = `/v1/organizations/${ORG}/projects/${PROJECT}/software-entities/late-fees/understanding`

    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    mocks.prisma.project.findMany.mockResolvedValue([
      { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
    ])
    mocks.prisma.projectTeam.findMany.mockResolvedValue([
      { projectId: PROJECT, teamId: 'team_1' },
    ])

    // 1. Service key without x-actor-membership-id passes Team middleware (never 503).
    expect((await request(app).get(stmtBase).set(serviceHeaders)).status).toBe(
      200
    )
    expect(
      (await request(app).get(understandingUrl).set(serviceHeaders)).status
    ).toBe(200)
    expect((await request(app).get(termBase).set(serviceHeaders)).status).toBe(
      200
    )
    expect(
      (
        await request(app).post(stmtBase).set(serviceHeaders).send({
          entity: 'late-fees',
          kind: 'rule',
          title: 'Service rule',
          statement: 'Written by service key.',
        })
      ).status
    ).toBe(201)
    expect(mocks.loadCoreTeamPeople).not.toHaveBeenCalled()

    // 2. Delegated worker (pjdt_) passes Team middleware (never 503).
    expect((await request(app).get(stmtBase).set(workerHeaders)).status).toBe(
      200
    )
    expect(
      (await request(app).get(understandingUrl).set(workerHeaders)).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .get(`${termBase}?project=${PROJECT}`)
          .set(workerHeaders)
      ).status
    ).toBe(200)
    expect(
      (
        await request(app).post(stmtBase).set(workerHeaders).send({
          entity: 'late-fees',
          kind: 'rule',
          title: 'Worker rule',
          statement: 'Proposed by worker.',
        })
      ).status
    ).toBe(201)
    expect(mocks.loadCoreTeamPeople).not.toHaveBeenCalled()

    // 3. Person WITHOUT Team access is denied by Team middleware.
    mocks.canReadTeamIssue.mockResolvedValue(false)
    mocks.canEditTeamIssue.mockResolvedValue(false)
    expect((await request(app).get(stmtBase).set(personHeaders)).status).toBe(
      404
    )
    expect(
      (await request(app).get(understandingUrl).set(personHeaders)).status
    ).toBe(404)
    expect(
      (
        await request(app)
          .get(`${termBase}?project=${PROJECT}`)
          .set(personHeaders)
      ).status
    ).toBe(404)

    // 4. Person WITH Team access passes both reads and writes.
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockResolvedValue(true)
    expect((await request(app).get(stmtBase).set(personHeaders)).status).toBe(
      200
    )
    expect(
      (await request(app).get(understandingUrl).set(personHeaders)).status
    ).toBe(200)
    expect(
      (
        await request(app).post(stmtBase).set(personHeaders).send({
          entity: 'late-fees',
          kind: 'rule',
          title: 'Person rule',
          statement: 'Written by person with team access.',
        })
      ).status
    ).toBe(201)
  })

  it('enforces Team EDIT access on glossary and knowledge-source writes under Team enforcement (Should fix 1)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    mocks.prisma.project.findMany.mockResolvedValue([
      { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
    ])
    mocks.prisma.projectTeam.findMany.mockResolvedValue([
      { projectId: PROJECT, teamId: 'team_readonly' },
    ])
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockResolvedValue(false)

    // Person with Team read-only access can read glossary terms...
    expect(
      (
        await request(app)
          .get(`${termBase}?project=${PROJECT}`)
          .set(personHeaders)
      ).status
    ).toBe(200)

    // ...but cannot create/update terms or upsert knowledge sources in that project.
    const createRes = await request(app)
      .post(termBase)
      .set(personHeaders)
      .send({ project: PROJECT, term: 'Fee', definition: 'A charge.' })
    expect(createRes.status).toBe(403)
    expect(createRes.body.error?.code).toBe('projects/forbidden')

    const patchRes = await request(app)
      .patch(`${termBase}/${TERM}`)
      .set(personHeaders)
      .send({ expectedRevision: 1, definition: 'Updated.' })
    expect(patchRes.status).toBe(403)
    expect(patchRes.body.error?.code).toBe('projects/forbidden')

    const sourceRes = await request(app)
      .put(`/v1/organizations/${ORG}/knowledge-sources`)
      .set(personHeaders)
      .send({
        repositoryId: REPO_1,
        path: 'docs/adr/001.md',
        kind: 'adr',
        contentHash: 'sha256:abc',
      })
    expect(sourceRes.status).toBe(403)
    expect(sourceRes.body.error?.code).toBe('projects/forbidden')

    // Granting Team edit access allows writes.
    mocks.canEditTeamIssue.mockResolvedValue(true)
    expect(
      (
        await request(app)
          .post(termBase)
          .set(personHeaders)
          .send({ project: PROJECT, term: 'Fee', definition: 'A charge.' })
      ).status
    ).toBe(201)
  })

  it('protects person-reviewed BehaviourChange from agent rewrites and clears review on person substantive edits (Should fix 3)', async () => {
    const app = buildApp()
    const workerHeaders = { authorization: `Bearer ${WORKER_TOKEN}` }
    const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const reviewedChange = {
      ...baseChangeRow,
      needsReview: false,
      reviewedByUserId: 'usr_verified',
      reviewedAt: NOW,
    }

    // Delegated worker and service key cannot rewrite a person-reviewed behaviour change.
    mocks.prisma.behaviourChange.findFirst.mockResolvedValueOnce(reviewedChange)
    const workerEdit = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(workerHeaders)
      .send({ summary: 'Tampered by worker', risk: 'low' })
    expect(workerEdit.status).toBe(403)
    expect(workerEdit.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    mocks.prisma.behaviourChange.findFirst.mockResolvedValueOnce(reviewedChange)
    const serviceEdit = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(serviceHeaders)
      .send({ before: 'old', after: 'new', category: 'fixed' })
    expect(serviceEdit.status).toBe(403)
    expect(serviceEdit.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )
    expect(mocks.prisma.behaviourChange.update).not.toHaveBeenCalled()

    // Person substantive edit without reviewed: true clears reviewedByUserId/reviewedAt and sets needsReview: true.
    mocks.prisma.behaviourChange.findFirst.mockResolvedValueOnce(reviewedChange)
    mocks.prisma.behaviourChange.update.mockResolvedValueOnce({
      ...reviewedChange,
      summary: 'Updated by person',
      reviewedByUserId: null,
      reviewedAt: null,
      needsReview: true,
    })
    const personEdit = await request(app)
      .patch(`${changeBase}/${CHANGE}`)
      .set(personHeaders)
      .send({ summary: 'Updated by person' })
    expect(personEdit.status).toBe(200)
    expect(mocks.prisma.behaviourChange.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          summary: 'Updated by person',
          reviewedByUserId: null,
          reviewedAt: null,
          needsReview: true,
        }),
      })
    )
  })

  it('filters Team-restricted projects in entityUnderstanding and scopes docsPage to the project (Should fix 6)', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    mocks.prisma.project.findMany.mockResolvedValue([
      { id: PROJECT, tenantId: TENANT, visibility: 'organization' },
      { id: OTHER_PROJECT, tenantId: TENANT, visibility: 'organization' },
    ])
    mocks.prisma.projectTeam.findMany.mockImplementation(
      async (args?: { where?: { projectId?: string } }) =>
        args?.where?.projectId === PROJECT
          ? [{ projectId: PROJECT, teamId: 'team_allowed' }]
          : [
              { projectId: PROJECT, teamId: 'team_allowed' },
              { projectId: OTHER_PROJECT, teamId: 'team_denied' },
            ]
    )
    mocks.canReadTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_allowed'
    )
    mocks.prisma.decisionReference.findMany.mockResolvedValueOnce([
      { decisionId: 'dec_team_restricted' },
    ])
    mocks.prisma.softwareEntityLink.findMany.mockResolvedValueOnce([
      { subjectId: 'iss_team_restricted' },
    ])

    const res = await request(app)
      .get(
        `/v1/organizations/${ORG}/projects/${PROJECT}/software-entities/late-fees/understanding`
      )
      .set(personHeaders)
    expect(res.status).toBe(200)
    expect(mocks.prisma.softwareEntityRelation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          toEntity: { project: { id: { notIn: [OTHER_PROJECT] } } },
        }),
      })
    )
    expect(mocks.prisma.decision.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ projectId: null }, { projectId: { notIn: [OTHER_PROJECT] } }],
        }),
      })
    )
    expect(mocks.prisma.issue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ projectId: null }, { projectId: { notIn: [OTHER_PROJECT] } }],
        }),
      })
    )
    expect(mocks.prisma.docsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: TENANT,
          projectId: PROJECT,
          entityId: ENTITY,
          archivedAt: null,
        }),
      })
    )
  })

  it('short-circuits no-op PATCH on agreed glossary term and rejects upsertSetting expectedRevision on initial create (Nits)', async () => {
    const app = buildApp()
    const workerHeaders = { authorization: `Bearer ${WORKER_TOKEN}` }
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    // 1. No-op PATCH ({ expectedRevision, note }) on an agreed glossary term does not bump revision or append history.
    mocks.prisma.glossaryTerm.findFirst.mockResolvedValue({
      ...baseTermRow,
      status: 'agreed',
      revision: 2,
    })
    const noopTerm = await request(app)
      .patch(`${termBase}/${TERM}`)
      .set(workerHeaders)
      .send({ expectedRevision: 2, note: 'No-op note' })
    expect(noopTerm.status).toBe(200)
    expect(noopTerm.body.data.revision).toBe(2)
    expect(mocks.prisma.glossaryTerm.updateMany).not.toHaveBeenCalled()
    expect(mocks.prisma.glossaryTermRevision.create).not.toHaveBeenCalled()

    // 2. upsertSetting with expectedRevision on initial create returns 409 conflict.
    mocks.prisma.softwareEntity.findFirst.mockResolvedValueOnce({
      id: ENTITY,
      key: 'late-fee-enabled',
      name: 'Late fee enabled',
      kind: 'setting',
    })
    mocks.prisma.softwareSetting.findUnique.mockResolvedValueOnce(null)
    const createConflict = await request(app)
      .put(`/v1/organizations/${ORG}/projects/${PROJECT}/settings`)
      .set(personHeaders)
      .send({
        entity: 'late-fee-enabled',
        valueType: 'boolean',
        expectedRevision: 3,
      })
    expect(createConflict.status).toBe(409)
    expect(createConflict.body.error?.code).toBe('projects/knowledge-conflict')
    expect(mocks.prisma.softwareSetting.create).not.toHaveBeenCalled()
  })
})

describe('software-entities routes enforce private-project access (fix-01-03 item 2)', () => {
  const entitiesBase = (project: string) =>
    `/v1/organizations/${ORG}/projects/${project}/software-entities`
  const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }
  const personViaService = {
    ...serviceHeaders,
    'x-actor-session-token': PERSON_TOKEN,
  }

  it('hides a private project from a non-member web user and from a viewer write, but not from a plain service', async () => {
    const app = buildApp()

    const hiddenRead = await request(app)
      .get(entitiesBase(PRIVATE_PROJECT))
      .set(personViaService)
    expect(hiddenRead.status).toBe(404)
    const hiddenWrite = await request(app)
      .post(`${entitiesBase(PRIVATE_PROJECT)}/late-fees/relations`)
      .set(personViaService)
      .send({})
    expect(hiddenWrite.status).toBe(404)

    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pmem_1',
      role: 'viewer',
    })
    mocks.prisma.projectMember.findMany.mockResolvedValue([
      { projectId: PROJECT, role: 'viewer' },
      { projectId: PRIVATE_PROJECT, role: 'viewer' },
    ])
    const viewerWrite = await request(app)
      .post(`${entitiesBase(PRIVATE_PROJECT)}/late-fees/relations`)
      .set(personViaService)
      .send({})
    expect(viewerWrite.status).toBe(403)
    const viewerRead = await request(app)
      .get(entitiesBase(PRIVATE_PROJECT))
      .set(personViaService)
    expect(viewerRead.status).not.toBe(404)

    mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
    mocks.prisma.projectMember.findMany.mockResolvedValue([])
    const service = await request(app)
      .get(entitiesBase(PRIVATE_PROJECT))
      .set(serviceHeaders)
    expect(service.status).not.toBe(404)
  })
})

describe('agreed statements guard every decided field (audit-a #10)', () => {
  it.each([
    ['why', 'A new reason'],
    ['risk', 'high'],
    ['question', 'A new question?'],
    ['recommendedAnswer', 'A new answer'],
  ])(
    'refuses a non-person changing %s on an agreed statement',
    async (field, value) => {
      mocks.prisma.softwareStatement.findFirst.mockResolvedValue({
        ...baseStatementRow,
        intent: 'agreed',
      })
      const res = await request(buildApp())
        .patch(`${stmtBase}/${STATEMENT}`)
        .set({ 'x-876-service-token': SERVICE_TOKEN })
        .send({ expectedRevision: 1, [field]: value })
      expect(res.status).toBe(403)
      expect(res.body.error?.code).toBe('projects/knowledge-person-required')
    }
  )
})

describe('an agent reports drift on an agreed statement (B6)', () => {
  it('may set observed differs with the Issue that tracks it, but still not change a decided field', async () => {
    mocks.prisma.softwareStatement.findFirst.mockResolvedValue({
      ...baseStatementRow,
      intent: 'agreed',
      observed: 'matches',
    })
    mocks.prisma.issue.findFirst.mockResolvedValue({ id: 'iss_1' })
    mocks.prisma.softwareStatement.updateMany.mockResolvedValue({ count: 1 })
    mocks.prisma.softwareStatement.findUniqueOrThrow.mockResolvedValue({
      ...baseStatementRow,
      intent: 'agreed',
      observed: 'differs',
      observedText: 'Code charges 3 percent.',
      issueId: 'iss_1',
      revision: 2,
    })
    const drift = await request(buildApp())
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        expectedRevision: 1,
        observed: 'differs',
        observedText: 'Code charges 3 percent.',
        issueId: 'iss_1',
      })
    expect(drift.status).toBe(200)
    const wording = await request(buildApp())
      .patch(`${stmtBase}/${STATEMENT}`)
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({ expectedRevision: 1, why: 'A new reason' })
    expect(wording.status).toBe(403)
  })
})
