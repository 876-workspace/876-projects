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

const mocks = vi.hoisted(() => ({
  verifySessionToken: vi.fn(),
  resolveSessionAccess: vi.fn(),
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  verifiedStatementIds: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn(), findMany: vi.fn() },
    softwareStatement: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    softwareBindingLink: { findMany: vi.fn() },
    docsPage: { findMany: vi.fn() },
    verification: { findMany: vi.fn() },
    behaviourChange: { findMany: vi.fn() },
    run: { findFirst: vi.fn() },
    planRevision: { findFirst: vi.fn() },
    repositoryChange: { findMany: vi.fn() },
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
vi.mock('../software/index.js', () => ({
  verifiedStatementIds: mocks.verifiedStatementIds,
}))
vi.mock('../teams/index.js', () => ({
  canReadTeamIssue: vi.fn(async () => true),
  canEditTeamIssue: vi.fn(async () => true),
  TeamOperationError: class TeamOperationError extends Error {
    code = 'projects/forbidden'
  },
}))
vi.mock('../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: vi.fn(async () => null),
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity: vi.fn(),
}))

import { createBehaviourRouter } from './behaviour.routes.js'
import { evaluatePreCodingBehaviourPlan } from './behaviour.plan-check.js'
import { evaluatePullRequestBehaviourCheck } from './behaviour.pr-check.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_inv'
const SERVICE_TOKEN = 'svc_plan_pr_test'
const NOW = 1_763_900_000n

const agentActor: KnowledgeActor = {
  kind: 'agent',
  userId: null,
  executionId: 'exec_1',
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
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntity.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findFirst.mockResolvedValue(null)
  mocks.prisma.docsPage.findMany.mockResolvedValue([])
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.behaviourChange.findMany.mockResolvedValue([])
  mocks.verifiedStatementIds.mockResolvedValue(new Set())
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) => fn(mocks.prisma)
  )
})

describe('Item 0: pre-coding Behaviour change list and risky-line owner questions', () => {
  it('flags missing Behaviour change list when a touched module has agreed rules (never blocking)', async () => {
    mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([
      {
        ownerId: 'swent_tax',
        binding: { locator: 'apps/invoice/src/tax.ts', kind: 'path' },
      },
    ])
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_tax',
        key: 'tax',
        slug: 'tax',
        name: 'Tax calculation',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Calculates GCT.',
        clientVisible: false,
        attributes: null,
      },
    ])
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_1',
        entityId: 'swent_tax',
        intent: 'agreed',
        risk: 'critical',
        kind: 'rule',
        scope: 'customer',
      },
    ])

    const res = await evaluatePreCodingBehaviourPlan(agentActor, ORG_1, PRJ_1, {
      markdown: '# Plan\n\n## Steps\n- Update rounding.',
      scopePaths: ['apps/invoice/src/tax.ts'],
    })
    expect(res.error).toBeNull()
    expect(res.data?.status).toBe('missing-list')
    expect(res.data?.blocksMerge).toBe(false)
    expect(res.data?.modulesWithAgreedRules).toHaveLength(1)
  })

  it('turns risky Behaviour change lines into proposed owner questions with recommended answers while ignoring unchanged-on-purpose lines', async () => {
    mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([
      {
        ownerId: 'swent_tax',
        binding: { locator: 'apps/invoice/src/tax.ts', kind: 'path' },
      },
    ])
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_tax',
        key: 'tax',
        slug: 'tax',
        name: 'Tax calculation',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Calculates GCT.',
        clientVisible: false,
        attributes: null,
      },
    ])
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_1',
        entityId: 'swent_tax',
        intent: 'agreed',
        risk: 'critical',
        kind: 'rule',
        scope: 'customer',
      },
    ])
    mocks.prisma.softwareStatement.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        ...data,
        revision: 1,
        answeredByUserId: null,
        answeredAt: null,
        reviewedByUserId: null,
        reviewedAt: null,
        decisionId: null,
        issueId: null,
        observedText: null,
        observedCommit: null,
        archivedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      })
    )

    const markdown = [
      '# Plan',
      '## Behaviour change',
      '- **Changed** (tax): Round GCT per line item. Recommended answer: Round half-up per line item.',
      '- **Unchanged on purpose** (tax): Zero-rated items stay 0%.',
    ].join('\n')

    const res = await evaluatePreCodingBehaviourPlan(agentActor, ORG_1, PRJ_1, {
      markdown,
      scopePaths: ['apps/invoice/src/tax.ts'],
      createQuestions: true,
    })
    expect(res.error).toBeNull()
    expect(res.data?.status).toBe('ok')
    expect(res.data?.blocksMerge).toBe(false)
    expect(res.data?.plannedChanges).toHaveLength(2)
    expect(res.data?.plannedChanges[0]?.needsOwnerQuestion).toBe(true)
    expect(res.data?.plannedChanges[1]?.needsOwnerQuestion).toBe(false)
    expect(res.data?.createdQuestions).toHaveLength(1)
    expect(res.data?.createdQuestions[0]?.intent).toBe('proposed')
    expect(res.data?.createdQuestions[0]?.recommendedAnswer).toBe(
      'Round half-up per line item.'
    )
  })
})

describe('Item 0b: PR check listing changed bound rules and pages', () => {
  function setupTaxFixture() {
    mocks.prisma.softwareBindingLink.findMany.mockImplementation(
      async (args: { where: { ownerType: string } }) =>
        args.where.ownerType === 'software-entity'
          ? [
              {
                ownerId: 'swent_tax',
                binding: { locator: 'apps/invoice/src/tax.ts', kind: 'path' },
              },
            ]
          : args.where.ownerType === 'statement'
            ? [
                {
                  ownerId: 'swst_crit',
                  binding: { locator: 'apps/invoice/src/tax.ts', kind: 'path' },
                },
              ]
            : []
    )
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_tax',
        key: 'tax',
        slug: 'tax',
        name: 'Tax calculation',
        kind: 'module',
        profile: 'business-rule',
        summary: 'GCT rules.',
        clientVisible: false,
        attributes: null,
      },
    ])
    mocks.prisma.docsPage.findMany.mockResolvedValue([
      {
        id: 'page_1',
        key: 'business-rule:tax',
        unitKey: 'business-rule:apps/invoice/tax',
        title: 'Tax rules',
        unitStatus: 'stale',
        entityId: 'swent_tax',
        sourceAnchors: [{ path: 'apps/invoice/src/tax.ts' }],
      },
    ])
  }

  it('reports affected rules and pages without blocking when non-critical or unagreed tests fail', async () => {
    setupTaxFixture()
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_high_agreed',
        entityId: 'swent_tax',
        key: 'high-rule',
        title: 'High risk rule',
        intent: 'agreed',
        risk: 'high',
        updatedAt: NOW,
      },
      {
        id: 'swst_crit_proposed',
        entityId: 'swent_tax',
        key: 'crit-proposed',
        title: 'Unagreed critical rule',
        intent: 'proposed',
        risk: 'critical',
        updatedAt: NOW,
      },
    ])

    const res = await evaluatePullRequestBehaviourCheck(
      agentActor,
      ORG_1,
      PRJ_1,
      {
        paths: ['apps/invoice/src/tax.ts'],
        testResults: [
          { statementId: 'swst_high_agreed', status: 'failed' },
          { statementId: 'swst_crit_proposed', status: 'failed' },
        ],
      }
    )
    expect(res.error).toBeNull()
    expect(res.data?.blocksMerge).toBe(false)
    expect(res.data?.conclusion).toBe('report')
    expect(res.data?.affectedRules).toHaveLength(2)
    expect(res.data?.affectedPages).toHaveLength(1)
    expect(res.data?.affectedPages[0]?.title).toBe('Tax rules')
    expect(res.data?.needsBehaviourChangeNote).toBe(true)
  })

  it('blocks merge ONLY when a test of an agreed critical rule fails', async () => {
    setupTaxFixture()
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_crit',
        entityId: 'swent_tax',
        key: 'gct-rounding',
        title: 'GCT rounding',
        intent: 'agreed',
        risk: 'critical',
        updatedAt: NOW,
      },
    ])

    const res = await evaluatePullRequestBehaviourCheck(
      agentActor,
      ORG_1,
      PRJ_1,
      {
        paths: ['apps/invoice/src/tax.ts'],
        testResults: [{ statementKey: 'gct-rounding', status: 'failed' }],
      }
    )
    expect(res.error).toBeNull()
    expect(res.data?.blocksMerge).toBe(true)
    expect(res.data?.conclusion).toBe('blocked')
    expect(res.data?.failingCriticalAgreedRules).toHaveLength(1)
    expect(res.data?.failingCriticalAgreedRules[0]?.statementId).toBe(
      'swst_crit'
    )
    expect(res.data?.summaryMarkdown).toContain('Blocked:')
  })

  it('isolates second organization over HTTP for plan-check and pr-check', async () => {
    const app = buildApp()
    const headers = { 'x-876-service-token': SERVICE_TOKEN }

    const planCrossOrg = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/behaviour-changes/plan-check`
      )
      .set(headers)
      .send({ markdown: '# Plan', scopePaths: ['apps/invoice/src/tax.ts'] })
    expect(planCrossOrg.status).toBe(404)

    const prCrossOrg = await request(app)
      .post(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/behaviour-changes/pr-check`
      )
      .set(headers)
      .send({ paths: ['apps/invoice/src/tax.ts'] })
    expect(prCrossOrg.status).toBe(404)
  })

  it('loads software-entity bound paths for entityRefs-only plan checks and rejects foreign runId in pr-check', async () => {
    mocks.prisma.softwareEntity.findMany.mockResolvedValueOnce([
      {
        id: 'swent_calc',
        key: 'calc',
        slug: 'calc',
        name: 'Calculator',
        kind: 'module',
        profile: 'generic',
        summary: 'Math helper.',
        clientVisible: false,
        attributes: null,
      },
    ])
    mocks.prisma.softwareBindingLink.findMany.mockImplementation(
      async (args: { where: { ownerType: string } }) =>
        args.where.ownerType === 'software-entity'
          ? [
              {
                ownerId: 'swent_calc',
                binding: { locator: 'apps/invoice/src/domain/tax-rates.ts' },
              },
            ]
          : []
    )
    mocks.prisma.softwareStatement.findMany.mockResolvedValueOnce([
      {
        id: 'swst_1',
        entityId: 'swent_calc',
        intent: 'agreed',
        risk: 'low',
        kind: 'rule',
        scope: 'organization',
      },
    ])

    const planRes = await evaluatePreCodingBehaviourPlan(agentActor, ORG_1, PRJ_1, {
      markdown: '## Behaviour change\n- Changed (calc): Adjust rounding mode.',
      scopePaths: [],
      entityRefs: ['calc'],
    })
    expect(planRes.error).toBeNull()
    expect(planRes.data?.plannedChanges[0]?.needsOwnerQuestion).toBe(true)
    expect(planRes.data?.plannedChanges[0]?.reasons).toContain('tax')

    // PR check rejects a runId from another/private project.
    mocks.prisma.run.findFirst.mockResolvedValueOnce(null)
    const prForeignRun = await evaluatePullRequestBehaviourCheck(
      agentActor,
      ORG_1,
      PRJ_1,
      {
        paths: [],
        runId: 'run_private_other_project',
      }
    )
    expect(prForeignRun.error?.code).toBe('projects/run-not-found')
  })
})
