import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
  verifyDelegationToken: vi.fn(),
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  createIssue: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn(), findMany: vi.fn() },
    softwareStatement: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    softwareStatementRevision: { create: vi.fn() },
    softwareBindingLink: { findMany: vi.fn() },
    verification: { findMany: vi.fn() },
    issue: { findFirst: vi.fn() },
    run: { findFirst: vi.fn() },
    planRevision: { findFirst: vi.fn() },
    repositoryChange: { findMany: vi.fn() },
    behaviourChange: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    activityEvent: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
  retrieve: mocks.retrieveProject,
}))
vi.mock('../issues/index.js', () => ({ create: mocks.createIssue }))
vi.mock('../teams/index.js', () => ({
  canReadTeamIssue: vi.fn(async () => true),
  canEditTeamIssue: vi.fn(async () => true),
  TeamOperationError: class TeamOperationError extends Error {
    code = 'projects/forbidden'
  },
}))
vi.mock('../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity: vi.fn(),
}))

import { createBehaviourRouter } from './behaviour.routes.js'
import {
  checkBehaviourChanges,
  createBehaviourChange,
  markBehaviourChangeSurprised,
  updateBehaviourChange,
} from './behaviour.service.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_1'
const SERVICE_TOKEN = 'svc_behaviour_test'
const PERSON_TOKEN = 'person_behaviour_token'
const NOW = 1_763_900_000n

const agentActor: KnowledgeActor = {
  kind: 'agent',
  userId: null,
  executionId: 'exec_1',
  delegatedProjectId: null,
}
const personActor: KnowledgeActor = {
  kind: 'person',
  userId: 'usr_owner',
  executionId: null,
  delegatedProjectId: null,
}

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/behaviour-changes',
    createBehaviourRouter()
  )
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === TEN_1 ? ORG_1 : tenantId === TEN_2 ? ORG_2 : null,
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
      loadCoreTeamPeople: async (orgId: string) =>
        orgId === ORG_1
          ? [
              {
                userId: 'usr_owner',
                membershipId: 'mem_owner',
                organizationRole: 'member',
                memberType: 'member',
                status: 'active',
                projectsAccess: true,
                permissions: ['projects.view', 'docs.maintain'],
              },
            ]
          : [],
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
    flags: {
      ...providers.flags,
      resolveTeamFlags: async () => new Set(),
    },
  })
  mocks.effectiveModules.mockResolvedValue({
    data: ['documentation', 'projects'],
    error: null,
  })
  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === ORG_1
      ? { id: TEN_1, organizationId: ORG_1 }
      : orgId === ORG_2
        ? { id: TEN_2, organizationId: ORG_2 }
        : null
  )
  mocks.resolveProject.mockImplementation(
    async (tenantId: string, projectRef: string) =>
      tenantId === TEN_1 && (projectRef === PRJ_1 || projectRef === 'INV')
        ? { id: PRJ_1, tenantId: TEN_1, key: 'INV', visibility: 'organization' }
        : null
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async (args: { where: { id: string; tenantId: string } }) =>
      args.where.tenantId === TEN_1 && args.where.id === PRJ_1
        ? { id: PRJ_1, tenantId: TEN_1, visibility: 'organization' }
        : null
  )
  mocks.prisma.projectMember.findFirst.mockResolvedValue({
    id: 'pm_1',
    role: 'lead',
  })
  mocks.verifyDelegationToken.mockResolvedValue({
    data: null,
    error: { code: 'projects/unauthorized' },
  })
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
  )
})

describe('behaviour service recording, risk enforcement, surprise, and tenant isolation', () => {
  it('raises agent low-risk label to high + needsReview when entity is money/tax/security', async () => {
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
      id: 'swent_inv',
      key: 'invoices',
      slug: 'invoices',
      name: 'Invoices',
      kind: 'module',
      profile: 'business-rule',
      summary: 'Invoice totals and tax lines.',
      clientVisible: false,
      attributes: null,
    })
    mocks.prisma.behaviourChange.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        ...data,
        reviewedByUserId: null,
        reviewedAt: null,
        surprised: false,
      })
    )

    const result = await createBehaviourChange(agentActor, ORG_1, PRJ_1, {
      entity: 'invoices',
      category: 'changed',
      summary: 'Rounds line-item tax before summing.',
      before: 'Rounded on invoice total.',
      after: 'Rounds per line item.',
      risk: 'low',
      needsReview: false,
    })

    expect(result.error).toBeNull()
    expect(result.data?.risk).toBe('high')
    expect(result.data?.needsReview).toBe(true)
  })

  it('prevents an agent from lowering risk/needsReview on PATCH while allowing raising them', async () => {
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
      id: 'swent_helper',
      key: 'string-helper',
      slug: 'string-helper',
      name: 'String helper',
      kind: 'module',
      profile: 'generic',
      summary: 'Internal formatting helper.',
      clientVisible: false,
      attributes: null,
    })
    mocks.prisma.behaviourChange.findFirst.mockResolvedValueOnce({
      id: 'bchg_1',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_helper',
      statementId: null,
      category: 'changed',
      summary: 'Normalized trim.',
      before: null,
      after: null,
      risk: 'high',
      pullRequest: null,
      commit: null,
      issueId: null,
      needsReview: true,
      reviewedByUserId: null,
      reviewedAt: null,
      surprised: false,
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
      createdAt: NOW,
      updatedAt: NOW,
    })
    mocks.prisma.behaviourChange.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'bchg_1',
        tenantId: TEN_1,
        projectId: PRJ_1,
        entityId: 'swent_helper',
        statementId: null,
        category: 'changed',
        summary: 'Normalized trim.',
        before: null,
        after: null,
        pullRequest: null,
        commit: null,
        issueId: null,
        reviewedByUserId: null,
        reviewedAt: null,
        surprised: false,
        createdByUserId: null,
        createdByExecutionId: 'exec_1',
        createdAt: NOW,
        updatedAt: NOW,
        risk: data.risk ?? 'high',
        needsReview: data.needsReview ?? true,
      })
    )

    const loweredAttempt = await updateBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      'bchg_1',
      { risk: 'low', needsReview: false }
    )
    expect(loweredAttempt.error).toBeNull()
    expect(loweredAttempt.data?.risk).toBe('high')
    expect(loweredAttempt.data?.needsReview).toBe(true)

    mocks.prisma.behaviourChange.findFirst.mockResolvedValueOnce({
      id: 'bchg_2',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_helper',
      statementId: null,
      category: 'changed',
      summary: 'Normalized trim.',
      before: null,
      after: null,
      risk: 'low',
      pullRequest: null,
      commit: null,
      issueId: null,
      needsReview: false,
      reviewedByUserId: null,
      reviewedAt: null,
      surprised: false,
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
      createdAt: NOW,
      updatedAt: NOW,
    })
    const raisedAttempt = await updateBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      'bchg_2',
      { risk: 'critical', needsReview: true }
    )
    expect(raisedAttempt.error).toBeNull()
    expect(raisedAttempt.data?.risk).toBe('critical')
    expect(raisedAttempt.data?.needsReview).toBe(true)
  })

  it('asks for a behaviour change when bound entity paths changed, accepts internal-only notes, and flags unexpected changes', async () => {
    mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([
      {
        ownerId: 'swent_inv',
        binding: { locator: 'apps/invoice/src/late-fees.ts', kind: 'path' },
      },
    ])
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_inv',
        key: 'late-fees',
        slug: 'late-fees',
        name: 'Late fees',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Applies late fees.',
        clientVisible: true,
        attributes: null,
      },
    ])
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_1',
        entityId: 'swent_inv',
        intent: 'agreed',
        risk: 'high',
        kind: 'rule',
        scope: 'customer',
        title: 'Grace period',
        statement: 'Invoices have a 7 day grace period.',
      },
    ])
    mocks.prisma.behaviourChange.findMany.mockResolvedValue([])

    const missing = await checkBehaviourChanges(agentActor, ORG_1, PRJ_1, {
      paths: ['apps/invoice/src/late-fees.ts'],
      issueId: 'iss_1',
    })
    expect(missing.error).toBeNull()
    expect(missing.data?.status).toBe('needs-behaviour-change')
    expect(missing.data?.blocksMerge).toBe(false)
    expect(missing.data?.drafts).toHaveLength(1)
    expect(missing.data?.drafts[0]?.risk).toBe('high')
    expect(missing.data?.drafts[0]?.needsReview).toBe(true)

    const internalOnly = await checkBehaviourChanges(agentActor, ORG_1, PRJ_1, {
      paths: ['apps/invoice/src/late-fees.ts'],
      issueId: 'iss_1',
      declaredNoBehaviourChange: true,
      noBehaviourChangeReason: 'Renamed internal helper variables only.',
    })
    expect(internalOnly.error).toBeNull()
    expect(internalOnly.data?.status).toBe('internal-only')
    expect(internalOnly.data?.blocksMerge).toBe(false)

    mocks.prisma.behaviourChange.findMany.mockResolvedValue([
      {
        id: 'bchg_extra',
        tenantId: TEN_1,
        projectId: PRJ_1,
        entityId: 'swent_inv',
        statementId: null,
        category: 'changed',
        summary: 'Late fees now apply to credit notes too.',
        before: 'Credit notes exempt.',
        after: 'Credit notes charged.',
        risk: 'high',
        pullRequest: null,
        commit: null,
        issueId: 'iss_1',
        needsReview: true,
        reviewedByUserId: null,
        reviewedAt: null,
        surprised: false,
        createdByUserId: null,
        createdByExecutionId: 'exec_1',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    const compared = await checkBehaviourChanges(agentActor, ORG_1, PRJ_1, {
      paths: ['apps/invoice/src/late-fees.ts'],
      issueId: 'iss_1',
      planMarkdown:
        '## Behaviour change\n- Unchanged on purpose (late-fees): Credit notes remain exempt from late fees.\n',
    })
    expect(compared.error).toBeNull()
    expect(compared.data?.unexpectedChanges).toHaveLength(1)
    expect(compared.data?.unexpectedChanges[0]?.changeId).toBe('bchg_extra')
  })

  it('files an Issue and lowers the linked statement to undecided on "This surprised me" (person-only)', async () => {
    const agentAttempt = await markBehaviourChangeSurprised(
      agentActor,
      ORG_1,
      PRJ_1,
      'bchg_1'
    )
    expect(agentAttempt.error?.code).toBe('projects/knowledge-person-required')

    mocks.prisma.behaviourChange.findFirst.mockResolvedValue({
      id: 'bchg_1',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_inv',
      statementId: 'swst_1',
      category: 'changed',
      summary: 'Voided invoices keep tax accrued.',
      before: 'Voided invoices cleared tax.',
      after: 'Voided invoices keep tax.',
      risk: 'critical',
      pullRequest: 'https://github.com/acme/inv/pull/42',
      commit: 'abc1234',
      issueId: null,
      needsReview: true,
      reviewedByUserId: null,
      reviewedAt: null,
      surprised: false,
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
      createdAt: NOW,
      updatedAt: NOW,
    })
    mocks.createIssue.mockResolvedValue({
      data: {
        id: 'iss_surprised',
        identifier: 'INV-99',
        title: 'Unexpected behaviour change: Voided invoices keep tax accrued.',
      },
      error: null,
    })
    mocks.prisma.behaviourChange.update.mockResolvedValue({
      id: 'bchg_1',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_inv',
      statementId: 'swst_1',
      category: 'changed',
      summary: 'Voided invoices keep tax accrued.',
      before: 'Voided invoices cleared tax.',
      after: 'Voided invoices keep tax.',
      risk: 'critical',
      pullRequest: 'https://github.com/acme/inv/pull/42',
      commit: 'abc1234',
      issueId: 'iss_surprised',
      needsReview: false,
      reviewedByUserId: 'usr_owner',
      reviewedAt: NOW,
      surprised: true,
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
      createdAt: NOW,
      updatedAt: NOW,
    })
    mocks.prisma.softwareStatement.findFirst.mockResolvedValue({
      id: 'swst_1',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_inv',
      key: 'void-clears-tax',
      kind: 'rule',
      title: 'Voided invoices clear tax',
      statement: 'Voiding an invoice removes its tax entry.',
      why: null,
      scope: 'customer',
      intent: 'agreed',
      observed: 'matches',
      observedText: null,
      observedCommit: null,
      risk: 'critical',
      question: null,
      recommendedAnswer: null,
      answeredByUserId: 'usr_owner',
      answeredAt: NOW,
      reviewedByUserId: 'usr_owner',
      reviewedAt: NOW,
      decisionId: null,
      issueId: null,
      revision: 1,
      createdByUserId: 'usr_owner',
      createdByExecutionId: null,
      archivedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    })
    mocks.prisma.softwareStatement.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'swst_1',
        tenantId: TEN_1,
        projectId: PRJ_1,
        entityId: 'swent_inv',
        key: 'void-clears-tax',
        kind: 'rule',
        title: 'Voided invoices clear tax',
        statement: 'Voiding an invoice removes its tax entry.',
        why: null,
        scope: 'customer',
        observed: 'matches',
        observedText: null,
        observedCommit: null,
        risk: 'critical',
        answeredByUserId: 'usr_owner',
        answeredAt: NOW,
        decisionId: null,
        createdByUserId: 'usr_owner',
        createdByExecutionId: null,
        archivedAt: null,
        createdAt: NOW,
        ...data,
      })
    )

    const result = await markBehaviourChangeSurprised(
      personActor,
      ORG_1,
      PRJ_1,
      'bchg_1',
      { note: 'This broke our tax ledger.' }
    )
    expect(result.error).toBeNull()
    expect(result.data?.issue.identifier).toBe('INV-99')
    expect(result.data?.change.surprised).toBe(true)
    expect(result.data?.change.reviewedByUserId).toBe('usr_owner')
    expect(result.data?.statement?.intent).toBe('undecided')
    expect(result.data?.statement?.facts.reviewed).toBe(false)
    expect(result.data?.statement?.issueId).toBe('iss_surprised')
    expect(result.data?.statement?.recommendedAnswer).toBe(
      'Voided invoices cleared tax.'
    )
    expect(mocks.prisma.softwareStatementRevision.create).toHaveBeenCalledOnce()
  })

  it('enforces second-organization isolation over HTTP on behaviour-changes routes', async () => {
    const app = buildApp()
    mocks.verifySessionToken.mockResolvedValue({
      userId: 'usr_org2',
      organizationId: ORG_2,
      realm: 'enterprise',
    })
    mocks.resolveSessionAccess.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'usr_org2',
        organizationId: ORG_2,
        permissions: ['projects.view', 'docs.maintain'],
        modules: ['documentation'],
      },
    })

    const crossOrgCheck = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/behaviour-changes/check`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({ paths: ['apps/invoice/src/late-fees.ts'] })
    expect(crossOrgCheck.status).toBe(404)

    const crossOrgSurprise = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/behaviour-changes/bchg_1/surprise`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({})
    expect(crossOrgSurprise.status).toBe(404)
  })

  it('queries software-entity bindings for risk floor and enforces risk floor on unlinked changes', async () => {
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
      id: 'swent_calc',
      key: 'calc',
      slug: 'calc',
      name: 'Calculator',
      kind: 'module',
      profile: 'generic',
      summary: 'Math helper.',
      clientVisible: false,
      attributes: null,
    })
    mocks.prisma.softwareBindingLink.findMany.mockImplementation(
      async (args: { where: { ownerType: string } }) =>
        args.where.ownerType === 'software-entity'
          ? [{ binding: { locator: 'apps/invoice/src/domain/tax-rates.ts' } }]
          : []
    )
    mocks.prisma.behaviourChange.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        ...data,
        reviewedByUserId: null,
        reviewedAt: null,
        surprised: false,
      })
    )

    const viaBoundPath = await createBehaviourChange(agentActor, ORG_1, PRJ_1, {
      entity: 'calc',
      category: 'changed',
      summary: 'Updated rounding mode.',
      risk: 'low',
      needsReview: false,
    })
    expect(viaBoundPath.error).toBeNull()
    expect(viaBoundPath.data?.risk).toBe('high')
    expect(viaBoundPath.data?.needsReview).toBe(true)
    expect(mocks.prisma.softwareBindingLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ownerType: 'software-entity' }),
      })
    )

    // Unlinked money change cannot be filed as low risk / needsReview false.
    const unlinkedMoney = await createBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      {
        category: 'changed',
        summary: 'Changes invoice late fee calculation.',
        risk: 'low',
        needsReview: false,
      }
    )
    expect(unlinkedMoney.error).toBeNull()
    expect(unlinkedMoney.data?.risk).toBe('high')
    expect(unlinkedMoney.data?.needsReview).toBe(true)

    // Unlinked benign change still requires review.
    const unlinkedBenign = await createBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      {
        category: 'changed',
        summary: 'Adjusted sidebar icon padding.',
        risk: 'low',
        needsReview: false,
      }
    )
    expect(unlinkedBenign.error).toBeNull()
    expect(unlinkedBenign.data?.risk).toBe('low')
    expect(unlinkedBenign.data?.needsReview).toBe(true)
  })

  it('rejects foreign/private project runId in checkBehaviourChanges without reading its paths or plan', async () => {
    mocks.prisma.run.findFirst.mockResolvedValueOnce(null)

    const result = await checkBehaviourChanges(agentActor, ORG_1, PRJ_1, {
      runId: 'run_from_private_project',
      paths: [],
    })
    expect(result.error?.code).toBe('projects/run-not-found')
    expect(mocks.prisma.repositoryChange.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.planRevision.findFirst).not.toHaveBeenCalled()
  })

  it('protects already-reviewed behaviour changes from agent PATCH mutations and empty-PATCH re-flagging', async () => {
    const reviewedRow = {
      id: 'bchg_rev',
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId: 'swent_inv',
      statementId: null,
      category: 'changed',
      summary: 'Updated invoice rounding.',
      before: null,
      after: null,
      risk: 'high',
      pullRequest: null,
      commit: null,
      issueId: null,
      needsReview: false,
      reviewedByUserId: 'usr_owner',
      reviewedAt: NOW,
      surprised: false,
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
      createdAt: NOW,
      updatedAt: NOW,
    }
    mocks.prisma.behaviourChange.findFirst.mockResolvedValue(reviewedRow)

    // No-op PATCH returns current row without flipping needsReview back to true.
    const noop = await updateBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      'bchg_rev',
      {}
    )
    expect(noop.error).toBeNull()
    expect(noop.data?.needsReview).toBe(false)
    expect(noop.data?.reviewedAt).toBe(Number(NOW))
    expect(mocks.prisma.behaviourChange.update).not.toHaveBeenCalled()

    // Agent attempting to mutate needsReview on an already-reviewed change is refused.
    const mutateNeedsReview = await updateBehaviourChange(
      agentActor,
      ORG_1,
      PRJ_1,
      'bchg_rev',
      { needsReview: true }
    )
    expect(mutateNeedsReview.error?.code).toBe(
      'projects/knowledge-person-required'
    )
    expect(mocks.prisma.behaviourChange.update).not.toHaveBeenCalled()
  })

  it('blocks delegated workers and service-key agents from setting reviewed, calling surprise, or reading another project', async () => {
    const app = buildApp()
    mocks.verifyDelegationToken.mockResolvedValue({
      data: {
        tokenId: 'dtok_1',
        executionId: 'agex_worker',
        runId: 'imprun_1',
        projectId: PRJ_1,
        issueIds: ['iss_1'],
        scopeRole: 'worker',
        capabilities: [
          'projects.read',
          'software.read',
          'software_change.propose',
        ],
      },
      error: null,
    })
    mocks.retrieveProject.mockResolvedValue({
      data: { id: 'prj_other', key: 'OTH' },
      error: null,
    })

    // Delegated worker cannot mark reviewed.
    const workerReview = await request(app)
      .patch(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/behaviour-changes/bchg_1`
      )
      .set({ authorization: 'Bearer pjdt_worker_secret' })
      .send({ reviewed: true })
    expect(workerReview.status).toBe(403)
    expect(workerReview.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )

    // Delegated worker cannot call surprise (blocked at worker allowlist).
    const workerSurprise = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/behaviour-changes/bchg_1/surprise`
      )
      .set({ authorization: 'Bearer pjdt_worker_secret' })
      .send({})
    expect(workerSurprise.status).toBe(403)

    // Delegated worker cannot read another project's behaviour changes.
    const workerOtherProject = await request(app)
      .get(`/v1/organizations/${ORG_1}/projects/prj_other/behaviour-changes`)
      .set({ authorization: 'Bearer pjdt_worker_secret' })
    expect(workerOtherProject.status).toBe(403)

    // Service-key agent with forged x-actor-user-id cannot mark reviewed or surprise.
    const forgedAgentSurprise = await request(app)
      .post(
        `/v1/organizations/${ORG_1}/projects/${PRJ_1}/behaviour-changes/bchg_1/surprise`
      )
      .set({
        'x-876-service-token': SERVICE_TOKEN,
        'x-issue-actor-type': 'agent',
        'x-actor-user-id': 'usr_owner',
      })
      .send({})
    expect(forgedAgentSurprise.status).toBe(403)
    expect(forgedAgentSurprise.body.error?.code).toBe(
      'projects/knowledge-person-required'
    )
  })
})
