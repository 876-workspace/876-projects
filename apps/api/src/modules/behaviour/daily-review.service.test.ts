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
  getPageReadsSummary: vi.fn(),
  verifiedStatementIds: vi.fn(),
  isNotificationEnabled: vi.fn(),
  createNotificationRecord: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    behaviourChange: { findMany: vi.fn() },
    softwareStatement: { findFirst: vi.fn(), findMany: vi.fn() },
    softwareEntity: { findMany: vi.fn() },
    softwareBindingLink: { findMany: vi.fn() },
    issue: { findMany: vi.fn() },
    verification: { findMany: vi.fn() },
    run: { findMany: vi.fn() },
    planRevision: { findMany: vi.fn() },
    decision: { findMany: vi.fn() },
    docsPage: { findMany: vi.fn() },
    activityEvent: { findMany: vi.fn(), create: vi.fn() },
    notification: { findFirst: vi.fn() },
    tenant: { findMany: vi.fn() },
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
vi.mock('../docs/index.js', () => ({
  getPageReadsSummary: mocks.getPageReadsSummary,
  listRecentInternalDocsPages: async () => mocks.prisma.docsPage.findMany(),
}))
vi.mock('../software/index.js', () => ({
  verifiedStatementIds: mocks.verifiedStatementIds,
}))
vi.mock('../automation/index.js', () => ({
  isNotificationEnabled: mocks.isNotificationEnabled,
  createNotificationRecord: mocks.createNotificationRecord,
}))
vi.mock('../teams/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../teams/index.js')>()),
  canReadTeamIssue: vi.fn(async () => true),
  canEditTeamIssue: vi.fn(async () => true),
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

import { createDailyReviewRouter } from './daily-review.routes.js'
import { sendDailyReviewInboxForUser } from './daily-review.inbox.js'
import {
  MAX_DAILY_QUESTIONS,
  MAX_WORTH_READING,
  deferDailyReviewQuestion,
  getDailyReview,
} from './daily-review.service.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_inv'
const PRJ_PRIV = 'prj_priv'
const SERVICE_TOKEN = 'svc_daily_review_test'
const PERSON_TOKEN = 'person_daily_review_token'
const REVIEW_DATE = '2026-11-23'
const DAY_NOON = BigInt(Date.UTC(2026, 10, 23, 12, 0, 0) / 1000)

const ownerActor: KnowledgeActor = {
  kind: 'person',
  userId: 'usr_owner',
  executionId: null,
  delegatedProjectId: null,
}

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createDailyReviewRouter())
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
      loadCoreTeamPeople: async () => [],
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
    async (tenantId: string, projectRef: string) => {
      if (tenantId === TEN_1 && (projectRef === PRJ_1 || projectRef === 'INV')) {
        return { id: PRJ_1, tenantId: TEN_1, key: 'INV', visibility: 'organization' }
      }
      if (tenantId === TEN_1 && projectRef === PRJ_PRIV) {
        return { id: PRJ_PRIV, tenantId: TEN_1, key: 'SEC', visibility: 'private' }
      }
      return null
    }
  )
  mocks.prisma.project.findMany.mockImplementation(
    async (args?: { where?: { tenantId?: string; visibility?: string } }) => {
      if (args?.where?.tenantId === TEN_2) return []
      if (args?.where?.visibility === 'private') {
        return [{ id: PRJ_PRIV, tenantId: TEN_1, visibility: 'private' }]
      }
      return [{ id: PRJ_1, key: 'INV', name: 'Invoice' }]
    }
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async (args: { where: { id: string; tenantId: string } }) =>
      args.where.tenantId === TEN_1 && args.where.id === PRJ_1
        ? { id: PRJ_1, tenantId: TEN_1, key: 'INV', name: 'Invoice', visibility: 'organization' }
        : null
  )
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.behaviourChange.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntity.findMany.mockResolvedValue([])
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.issue.findMany.mockResolvedValue([])
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.run.findMany.mockResolvedValue([])
  mocks.prisma.planRevision.findMany.mockResolvedValue([])
  mocks.prisma.decision.findMany.mockResolvedValue([])
  mocks.prisma.docsPage.findMany.mockResolvedValue([])
  mocks.prisma.activityEvent.findMany.mockResolvedValue([])
  mocks.prisma.notification.findFirst.mockResolvedValue(null)
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) => fn(mocks.prisma)
  )
  mocks.verifiedStatementIds.mockResolvedValue(new Set())
  mocks.getPageReadsSummary.mockResolvedValue({
    data: {
      object: 'projects.docs-page-reads',
      projectId: PRJ_1,
      days: 30,
      sinceDay: 20750,
      untilDay: 20780,
      totalReads: 0,
      uniqueReaders: 0,
      byPage: [],
      byKind: [],
      unreadKinds: [],
      stoppedKinds: [],
    },
    error: null,
  })
  mocks.isNotificationEnabled.mockResolvedValue(true)
  mocks.createNotificationRecord.mockResolvedValue({ id: 'ntf_1' })
})

describe('daily review service, ranking, caps, empty day, inbox, and isolation', () => {
  it('returns empty day with "Nothing changed"', async () => {
    const res = await getDailyReview(ownerActor, ORG_1, { date: REVIEW_DATE })
    expect(res.error).toBeNull()
    expect(res.data?.empty).toBe(true)
    expect(res.data?.emptyMessage).toBe('Nothing changed')
    expect(res.data?.changed).toEqual([])
    expect(res.data?.needsYou).toEqual([])
    expect(res.data?.differs).toEqual([])
    expect(res.data?.worthReading).toEqual([])
    expect(res.data?.waiting.total).toBe(0)
  })

  it('caps Needs you at 5 questions ranked riskiest first, puts overflow and deferred in Waiting, and caps Worth reading at 3', async () => {
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_inv',
        projectId: PRJ_1,
        key: 'invoices',
        slug: 'invoices',
        name: 'Invoices',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Billing and invoices.',
        clientVisible: true,
        attributes: null,
      },
      {
        id: 'swent_fmt',
        projectId: PRJ_1,
        key: 'formatter',
        slug: 'formatter',
        name: 'Formatter',
        kind: 'module',
        profile: 'generic',
        summary: 'Text formatting.',
        clientVisible: false,
        attributes: null,
      },
    ])

    const makeQuestion = (
      id: string,
      risk: 'low' | 'medium' | 'high' | 'critical',
      entityId: string,
      updatedAt: bigint
    ) => ({
      id,
      tenantId: TEN_1,
      projectId: PRJ_1,
      entityId,
      key: id,
      kind: 'rule',
      title: `Rule ${id}`,
      statement: `Statement ${id}`,
      why: null,
      scope: 'organization',
      intent: 'undecided',
      observed: 'unknown',
      observedText: null,
      observedCommit: null,
      risk,
      question: `Question ${id}?`,
      recommendedAnswer: `Answer ${id}.`,
      answeredByUserId: null,
      answeredAt: null,
      reviewedByUserId: null,
      reviewedAt: null,
      decisionId: null,
      issueId: null,
      revision: 1,
      createdByUserId: null,
      createdByExecutionId: null,
      archivedAt: null,
      createdAt: updatedAt,
      updatedAt,
    })

    // 7 questions total: 1 deferred, 6 eligible -> top 5 in Needs you, 1 extra + 1 deferred in Waiting.
    mocks.prisma.softwareStatement.findMany
      .mockResolvedValueOnce([
        makeQuestion('q_low_1', 'low', 'swent_fmt', 100n),
        makeQuestion('q_med_1', 'medium', 'swent_fmt', 200n),
        makeQuestion('q_crit_1', 'critical', 'swent_inv', 300n),
        makeQuestion('q_high_2', 'high', 'swent_fmt', 400n),
        makeQuestion('q_high_1', 'high', 'swent_inv', 350n),
        makeQuestion('q_crit_2', 'critical', 'swent_fmt', 500n),
        makeQuestion('q_deferred', 'critical', 'swent_inv', 600n),
      ])
      .mockResolvedValueOnce([]) // differs

    mocks.prisma.activityEvent.findMany.mockResolvedValue([
      {
        entityId: 'q_deferred',
        metadata: { date: REVIEW_DATE, deferredUntil: Number(DAY_NOON) + 50000 },
      },
    ])

    // 5 decisions today -> worthReading capped strictly at 3
    mocks.prisma.decision.findMany.mockResolvedValue([
      { id: 'dec_1', projectId: PRJ_1, number: 1, title: 'One', status: 'accepted', updatedAt: DAY_NOON },
      { id: 'dec_2', projectId: PRJ_1, number: 2, title: 'Two', status: 'accepted', updatedAt: DAY_NOON },
      { id: 'dec_3', projectId: PRJ_1, number: 3, title: 'Three', status: 'accepted', updatedAt: DAY_NOON },
      { id: 'dec_4', projectId: PRJ_1, number: 4, title: 'Four', status: 'accepted', updatedAt: DAY_NOON },
    ])

    const res = await getDailyReview(ownerActor, ORG_1, { date: REVIEW_DATE })
    expect(res.error).toBeNull()
    expect(res.data?.needsYou).toHaveLength(MAX_DAILY_QUESTIONS)
    // Order: critical on alwaysForReview (swent_inv) first, then critical on swent_fmt,
    // then high on swent_inv (alwaysForReview), then high on swent_fmt, then medium.
    expect(res.data?.needsYou.map((q) => q.statementId)).toEqual([
      'q_crit_1',
      'q_crit_2',
      'q_high_1',
      'q_high_2',
      'q_med_1',
    ])
    expect(res.data?.waiting).toEqual({
      total: 2,
      extraQuestions: 1,
      deferredQuestions: 1,
      unreviewedLowRiskChanges: 0,
    })
    expect(res.data?.worthReading).toHaveLength(MAX_WORTH_READING)
  })

  it('keeps reviewed state separate from tests passing on each change', async () => {
    mocks.prisma.behaviourChange.findMany.mockResolvedValue([
      {
        id: 'bchg_1',
        tenantId: TEN_1,
        projectId: PRJ_1,
        entityId: 'swent_inv',
        statementId: 'swst_1',
        category: 'changed',
        summary: 'Late fee grace period changed to 14 days.',
        before: '7 days',
        after: '14 days',
        risk: 'high',
        pullRequest: 'https://github.com/acme/inv/pull/12',
        commit: 'abc1234',
        issueId: 'iss_1',
        needsReview: true,
        reviewedByUserId: null,
        reviewedAt: null,
        surprised: false,
        createdByUserId: null,
        createdByExecutionId: 'exec_1',
        createdAt: DAY_NOON,
        updatedAt: DAY_NOON,
      },
    ])
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'swent_inv',
        projectId: PRJ_1,
        key: 'invoices',
        slug: 'invoices',
        name: 'Invoices',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Billing',
        clientVisible: true,
        attributes: null,
      },
    ])
    mocks.prisma.softwareStatement.findMany
      .mockResolvedValueOnce([]) // questions
      .mockResolvedValueOnce([]) // differs
      .mockResolvedValueOnce([
        {
          id: 'swst_1',
          title: 'Grace period',
          intent: 'agreed',
          risk: 'high',
          kind: 'rule',
          scope: 'customer',
          statement: '14 day grace period.',
          revision: 2,
          updatedAt: DAY_NOON,
        },
      ])
    mocks.verifiedStatementIds.mockResolvedValue(new Set(['swst_1']))
    mocks.prisma.issue.findMany.mockResolvedValue([
      { id: 'iss_1', identifier: 'INV-12' },
    ])

    const res = await getDailyReview(ownerActor, ORG_1, { date: REVIEW_DATE })
    expect(res.error).toBeNull()
    const change = res.data?.changed[0]?.changes[0]
    expect(change?.testsPassing).toBe('passed')
    expect(change?.reviewed).toBe(false)
    expect(change?.needsReview).toBe(true)
    expect(change?.changeTourHref).toBe('/projects/prj_inv/change-tours/INV-12')
  })

  it('creates at most one daily inbox item per user per day and isolates second organization', async () => {
    mocks.prisma.behaviourChange.findMany.mockResolvedValue([
      {
        id: 'bchg_1',
        tenantId: TEN_1,
        projectId: PRJ_1,
        entityId: null,
        statementId: null,
        category: 'added',
        summary: 'Added export button.',
        before: null,
        after: 'Users can export CSV.',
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
        createdAt: DAY_NOON,
        updatedAt: DAY_NOON,
      },
    ])

    const first = await sendDailyReviewInboxForUser({
      organizationId: ORG_1,
      tenantId: TEN_1,
      userId: 'usr_owner',
      date: REVIEW_DATE,
    })
    expect(first.created).toBe(true)
    expect(mocks.createNotificationRecord).toHaveBeenCalledWith(
      TEN_1,
      expect.objectContaining({
        userId: 'usr_owner',
        kind: 'daily_review',
        subjectType: 'daily-review',
        subjectId: REVIEW_DATE,
        dedupeKey: `daily-review:${TEN_1}:usr_owner:${REVIEW_DATE}`,
      })
    )

    // Second run same day sees existing dedupeKey and creates nothing.
    mocks.prisma.notification.findFirst.mockResolvedValueOnce({ id: 'ntf_1' })
    const second = await sendDailyReviewInboxForUser({
      organizationId: ORG_1,
      tenantId: TEN_1,
      userId: 'usr_owner',
      date: REVIEW_DATE,
    })
    expect(second.created).toBe(false)
    expect(mocks.createNotificationRecord).toHaveBeenCalledTimes(1)

    // Second organization sees empty day and cannot see ORG_1 project.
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
        permissions: ['projects.view'],
        modules: ['documentation'],
      },
    })
    const org2Res = await request(app)
      .get(`/v1/organizations/${ORG_2}/daily-review?date=${REVIEW_DATE}`)
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
    expect(org2Res.status).toBe(200)
    expect(org2Res.body.data.empty).toBe(true)
    expect(org2Res.body.data.emptyMessage).toBe('Nothing changed')

    const org2ProjectRes = await request(app)
      .get(
        `/v1/organizations/${ORG_2}/projects/${PRJ_1}/daily-review?date=${REVIEW_DATE}`
      )
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
    expect(org2ProjectRes.status).toBe(404)
  })

  it('requires a person to defer a question ("Later") and hides private projects', async () => {
    const agentAttempt = await deferDailyReviewQuestion(
      { kind: 'agent', userId: null, executionId: 'exec_1', delegatedProjectId: null },
      ORG_1,
      'swst_1',
      REVIEW_DATE
    )
    expect(agentAttempt.error?.code).toBe('projects/knowledge-person-required')

    mocks.prisma.softwareStatement.findFirst.mockResolvedValueOnce({
      id: 'swst_priv',
      projectId: PRJ_PRIV,
      project: { id: PRJ_PRIV, tenantId: TEN_1, visibility: 'private' },
    })
    mocks.prisma.projectMember.findFirst.mockResolvedValueOnce(null)
    const privateAttempt = await deferDailyReviewQuestion(
      ownerActor,
      ORG_1,
      'swst_priv',
      REVIEW_DATE
    )
    expect(privateAttempt.error?.code).toBe('projects/software-statement-not-found')
  })
})
