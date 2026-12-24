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
  verifyDelegationToken: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  effectiveModules: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  retrieveProject: vi.fn(),
  getPageReadsSummary: vi.fn(),
  verifiedStatementIds: vi.fn(),
  isNotificationEnabled: vi.fn(),
  createNotificationRecord: vi.fn(),
  prisma: {
    $queryRaw: vi.fn(),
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
vi.mock('../teams/index.js', () => ({
  canReadTeamIssue: vi.fn(async () => true),
  listReadableTeamIds: vi.fn(async () => ['team_readable']),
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

import { createDailyReviewRouter } from './daily-review.routes.js'
import {
  notifyDailyReviewForOrganization,
  sendDailyReviewInboxForUser,
} from './daily-review.inbox.js'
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
      loadCoreTeamPeople: mocks.loadCoreTeamPeople,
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
  mocks.verifyDelegationToken.mockResolvedValue({
    data: null,
    error: { code: 'projects/unauthorized' },
  })
  mocks.loadCoreTeamPeople.mockImplementation(async (orgId: string) =>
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
          {
            userId: 'usr_admin',
            membershipId: 'mem_admin',
            organizationRole: 'admin',
            memberType: 'member',
            status: 'active',
            projectsAccess: true,
            permissions: ['projects.view', 'docs.maintain'],
          },
          {
            userId: 'usr_guest',
            membershipId: 'mem_guest',
            organizationRole: 'guest',
            memberType: 'guest',
            status: 'active',
            projectsAccess: true,
            permissions: ['projects.view'],
          },
          {
            userId: 'usr_revoked',
            membershipId: 'mem_revoked',
            organizationRole: 'member',
            memberType: 'member',
            status: 'inactive',
            projectsAccess: false,
            permissions: [],
          },
        ]
      : orgId === ORG_2
        ? [
            {
              userId: 'usr_org2',
              membershipId: 'mem_org2',
              organizationRole: 'member',
              memberType: 'member',
              status: 'active',
              projectsAccess: true,
              permissions: ['projects.view', 'docs.maintain'],
            },
          ]
        : []
  )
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
      if (
        tenantId === TEN_1 &&
        (projectRef === PRJ_1 || projectRef === 'INV')
      ) {
        return {
          id: PRJ_1,
          tenantId: TEN_1,
          key: 'INV',
          visibility: 'organization',
        }
      }
      if (tenantId === TEN_1 && projectRef === PRJ_PRIV) {
        return {
          id: PRJ_PRIV,
          tenantId: TEN_1,
          key: 'SEC',
          visibility: 'private',
        }
      }
      return null
    }
  )
  mocks.prisma.$queryRaw.mockResolvedValue([])
  mocks.prisma.project.findMany.mockImplementation(
    async (args?: {
      where?: {
        tenantId?: string
        visibility?: string
        id?: { notIn?: string[] }
      }
    }) => {
      if (args?.where?.tenantId === TEN_2) return []
      const all = [
        {
          id: PRJ_1,
          tenantId: TEN_1,
          key: 'INV',
          name: 'Invoice',
          visibility: 'organization',
        },
        {
          id: PRJ_PRIV,
          tenantId: TEN_1,
          key: 'SEC',
          name: 'Secret',
          visibility: 'private',
        },
      ]
      if (args?.where?.visibility === 'private') {
        return all.filter((project) => project.visibility === 'private')
      }
      const excluded = new Set(args?.where?.id?.notIn ?? [])
      return all.filter((project) => !excluded.has(project.id))
    }
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async (args: { where: { id: string; tenantId: string } }) => {
      if (args.where.tenantId === TEN_1 && args.where.id === PRJ_1) {
        return {
          id: PRJ_1,
          tenantId: TEN_1,
          key: 'INV',
          name: 'Invoice',
          visibility: 'organization',
        }
      }
      if (args.where.tenantId === TEN_1 && args.where.id === PRJ_PRIV) {
        return {
          id: PRJ_PRIV,
          tenantId: TEN_1,
          key: 'SEC',
          name: 'Secret',
          visibility: 'private',
        }
      }
      return null
    }
  )
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.projectMember.findMany.mockResolvedValue([])
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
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
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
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
        metadata: {
          date: REVIEW_DATE,
          deferredUntil: Number(DAY_NOON) + 50000,
        },
      },
    ])

    // 5 decisions today -> worthReading capped strictly at 3
    mocks.prisma.decision.findMany.mockResolvedValue([
      {
        id: 'dec_1',
        projectId: PRJ_1,
        number: 1,
        title: 'One',
        status: 'accepted',
        updatedAt: DAY_NOON,
      },
      {
        id: 'dec_2',
        projectId: PRJ_1,
        number: 2,
        title: 'Two',
        status: 'accepted',
        updatedAt: DAY_NOON,
      },
      {
        id: 'dec_3',
        projectId: PRJ_1,
        number: 3,
        title: 'Three',
        status: 'accepted',
        updatedAt: DAY_NOON,
      },
      {
        id: 'dec_4',
        projectId: PRJ_1,
        number: 4,
        title: 'Four',
        status: 'accepted',
        updatedAt: DAY_NOON,
      },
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
      {
        kind: 'agent',
        userId: null,
        executionId: 'exec_1',
        delegatedProjectId: null,
      },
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
    expect(privateAttempt.error?.code).toBe(
      'projects/software-statement-not-found'
    )
  })

  it('never leaks organization or private projects to guests or revoked users in daily inbox notifications', async () => {
    mocks.prisma.behaviourChange.findMany.mockImplementation(
      async (args: { where: { projectId: { in: string[] } } }) =>
        args.where.projectId.in.includes(PRJ_1)
          ? [
              {
                id: 'bchg_org',
                tenantId: TEN_1,
                projectId: PRJ_1,
                entityId: null,
                statementId: null,
                category: 'added',
                summary: 'Added invoice export.',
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
                createdAt: DAY_NOON,
                updatedAt: DAY_NOON,
              },
            ]
          : []
    )

    // Guest not on PRJ_1 must NOT receive organization project changes in inbox.
    const guestInbox = await sendDailyReviewInboxForUser({
      organizationId: ORG_1,
      tenantId: TEN_1,
      userId: 'usr_guest',
      date: REVIEW_DATE,
    })
    expect(guestInbox.created).toBe(false)

    // Inactive/revoked user must NOT receive organization project changes in inbox.
    const revokedInbox = await sendDailyReviewInboxForUser({
      organizationId: ORG_1,
      tenantId: TEN_1,
      userId: 'usr_revoked',
      date: REVIEW_DATE,
    })
    expect(revokedInbox.created).toBe(false)
    expect(mocks.createNotificationRecord).not.toHaveBeenCalled()
  })

  it('blocks agents, workers, and non-admins on POST /daily-review/notify and hides private projects across all review routes', async () => {
    const app = buildApp()

    // Non-admin member probing private project via /daily-review/notify gets 404 (no oracle).
    mocks.verifySessionToken.mockResolvedValue({
      userId: 'usr_owner',
      organizationId: ORG_1,
      realm: 'enterprise',
    })
    mocks.resolveSessionAccess.mockResolvedValue({
      status: 'ok',
      access: {
        userId: 'usr_owner',
        organizationId: ORG_1,
        membershipId: 'mem_owner',
        organizationRole: 'member',
        memberType: 'member',
        permissions: ['projects.view', 'docs.maintain'],
        modules: ['documentation'],
      },
    })
    const notifyPrivateProbe = await request(app)
      .post(`/v1/organizations/${ORG_1}/daily-review/notify`)
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({
        date: REVIEW_DATE,
        project: PRJ_PRIV,
        userIds: ['usr_admin'],
        includeEmpty: true,
      })
    expect(notifyPrivateProbe.status).toBe(404)

    // Non-admin member cannot trigger org-wide notify.
    const notifyNonAdmin = await request(app)
      .post(`/v1/organizations/${ORG_1}/daily-review/notify`)
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({ date: REVIEW_DATE, userIds: ['usr_admin'], includeEmpty: true })
    expect(notifyNonAdmin.status).toBe(403)

    // Agent on service key cannot trigger notify.
    const notifyAgent = await request(app)
      .post(`/v1/organizations/${ORG_1}/daily-review/notify`)
      .set({
        'x-876-service-token': SERVICE_TOKEN,
        'x-issue-actor-type': 'agent',
      })
      .send({ date: REVIEW_DATE, userIds: ['usr_owner'], includeEmpty: true })
    expect(notifyAgent.status).toBe(403)

    // Delegated worker cannot call /daily-review, /projects/:id/daily-review, /defer, or /notify.
    mocks.verifyDelegationToken.mockResolvedValue({
      data: {
        tokenId: 'dtok_1',
        executionId: 'agex_worker',
        runId: 'imprun_1',
        projectId: PRJ_1,
        issueIds: ['iss_1'],
        scopeRole: 'worker',
        capabilities: ['projects.read', 'software.read'],
      },
      error: null,
    })
    for (const [method, url] of [
      ['get', `/v1/organizations/${ORG_1}/daily-review`],
      ['get', `/v1/organizations/${ORG_1}/projects/${PRJ_1}/daily-review`],
      [
        'post',
        `/v1/organizations/${ORG_1}/daily-review/questions/swst_1/defer`,
      ],
      ['post', `/v1/organizations/${ORG_1}/daily-review/notify`],
    ] as const) {
      const res = await request(app)[method](url).set({
        authorization: 'Bearer pjdt_worker_secret',
      })
      expect(res.status).toBe(403)
    }

    // Org admin CAN trigger notify.
    const adminNotify = await notifyDailyReviewForOrganization(
      ORG_1,
      { date: REVIEW_DATE, userIds: ['usr_owner'], includeEmpty: true },
      {
        kind: 'person',
        userId: 'usr_admin',
        executionId: null,
        delegatedProjectId: null,
        organizationId: ORG_1,
        isAdmin: true,
        memberType: 'member',
      }
    )
    expect(adminNotify.error).toBeNull()
    expect(adminNotify.data?.notified).toBe(1)

    // Daily review queries software-entity bindings and restricts differs to agreed statements.
    await getDailyReview(ownerActor, ORG_1, { date: REVIEW_DATE })
    expect(mocks.prisma.softwareStatement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          intent: 'agreed',
          observed: 'differs',
        }),
      })
    )
  })
})

describe('daily merge closeout evidence', () => {
  const merged = {
    issueId: 'issue_verified',
    identifier: 'INV-8',
    title: 'Check closeout',
    number: 34,
    mergedAt: DAY_NOON,
    hasOpenRun: true,
  }

  it('adds closeout evidence to a previously empty day without changing issue state', async () => {
    mocks.prisma.$queryRaw.mockResolvedValueOnce([merged])
    const result = await getDailyReview(ownerActor, ORG_1, {
      date: REVIEW_DATE,
      project: 'INV',
    })
    expect(result.data?.empty).toBe(false)
    expect(result.data?.mergedCloseout).toEqual({
      available: true,
      more: false,
      items: [{ ...merged, mergedAt: Number(DAY_NOON) }],
    })
    expect(mocks.prisma.$queryRaw.mock.calls[0]).toContainEqual([PRJ_1])
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
  })

  it('keeps the rest of the review available when the optional projection fails', async () => {
    mocks.prisma.$queryRaw.mockRejectedValueOnce(new Error('fixture failure'))
    const result = await getDailyReview(ownerActor, ORG_1, {
      date: REVIEW_DATE,
      project: 'INV',
    })
    expect(result.error).toBeNull()
    expect(result.data?.mergedCloseout).toEqual({
      available: false,
      more: false,
      items: [],
    })
  })

  it('includes new evidence in the opted-in digest but does not repeat older closeout-only alerts', async () => {
    mocks.prisma.$queryRaw.mockResolvedValueOnce([merged])
    mocks.prisma.$queryRaw.mockResolvedValueOnce([
      { ...merged, mergedAt: DAY_NOON - 86400n },
    ])
    const notify = () =>
      sendDailyReviewInboxForUser({
        organizationId: ORG_1,
        tenantId: TEN_1,
        userId: ownerActor.userId!,
        date: REVIEW_DATE,
      })
    expect((await notify()).created).toBe(true)
    expect(mocks.createNotificationRecord).toHaveBeenCalledWith(
      TEN_1,
      expect.objectContaining({
        title: expect.stringContaining('1 merged Issue still open'),
      })
    )
    expect((await notify()).created).toBe(false)
    expect(mocks.createNotificationRecord).toHaveBeenCalledTimes(1)
  })
})
