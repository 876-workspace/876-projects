import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { createSeedInternalDocsPage } from '../docs/index.js'
import * as issues from '../issues/index.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'
import { createBehaviourChange } from './behaviour.service.js'
import { sendDailyReviewInboxForUser } from './daily-review.inbox.js'
import { getDailyReview, parseUtcDateWindow } from './daily-review.service.js'

export type SeededFullDayResult = {
  date: string
  projectId: string
  entityIds: { lateFees: string; tax: string; quotes: string }
  changeIds: string[]
  questionStatementIds: string[]
  differsStatementId: string
  unreadPageId: string
  inboxNotificationId: string | null
  review: NonNullable<Awaited<ReturnType<typeof getDailyReview>>['data']>
}

/**
 * Seeds a complete, realistic day of Daily Review data inside a local test
 * database (Modules, agreed/proposed/undecided/differs statements, passing
 * verification, behaviour changes, a Decision, an unread Docs page, and one
 * daily Inbox item) and returns the computed DailyReview read model.
 */
export async function seedFullDayDailyReview(params: {
  organizationId: string
  tenantId: string
  projectId: string
  ownerUserId: string
  date?: string
}): Promise<SeededFullDayResult> {
  const date = params.date ?? '2026-11-23'
  const parsed = parseUtcDateWindow(date)
  if (parsed.error) throw new Error(parsed.error.message)
  const dayNoon = BigInt(parsed.window.startAt + 12 * 3600)

  const suffix = generateId('softwareEntity').slice(-6)
  const lateFeesId = generateId('softwareEntity')
  const taxId = generateId('softwareEntity')
  const quotesId = generateId('softwareEntity')

  await prisma.softwareEntity.createMany({
    data: [
      {
        id: lateFeesId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        key: `late-fees-${suffix}`,
        slug: `late-fees-${suffix}`,
        name: 'Late fees',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Overdue invoice late fee calculation.',
        clientVisible: true,
        createdAt: dayNoon,
        updatedAt: dayNoon,
      },
      {
        id: taxId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        key: `tax-rules-${suffix}`,
        slug: `tax-rules-${suffix}`,
        name: 'Tax calculation',
        kind: 'module',
        profile: 'business-rule',
        summary: 'GCT tax rounding and filing totals.',
        clientVisible: true,
        createdAt: dayNoon,
        updatedAt: dayNoon,
      },
      {
        id: quotesId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        key: `quotes-${suffix}`,
        slug: `quotes-${suffix}`,
        name: 'Quotes',
        kind: 'module',
        profile: 'business-rule',
        summary: 'Customer quote lifecycle and expiry.',
        clientVisible: true,
        createdAt: dayNoon,
        updatedAt: dayNoon,
      },
    ],
  })

  const createdIssue = await issues.create(params.organizationId, {
    projectId: params.projectId,
    title: 'Expired quotes still accept clicks',
    description: 'Public quote link still shows Accept after expiry.',
    creatorUserId: params.ownerUserId,
  })
  if (createdIssue.error || !createdIssue.data) {
    throw new Error(
      createdIssue.error?.message ?? 'Failed to seed daily review issue'
    )
  }
  const issueId = createdIssue.data.id

  const agreedStmtId = generateId('softwareStatement')
  const differsStmtId = generateId('softwareStatement')
  const questionIds = Array.from({ length: 6 }, () =>
    generateId('softwareStatement')
  )

  await prisma.softwareStatement.createMany({
    data: [
      {
        id: agreedStmtId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        entityId: lateFeesId,
        key: `grace-period-${suffix}`,
        kind: 'rule',
        title: 'Late fee grace period',
        statement: 'A 2% late fee applies 14 days after the due date.',
        scope: 'customer',
        intent: 'agreed',
        observed: 'matches',
        risk: 'high',
        answeredByUserId: params.ownerUserId,
        answeredAt: dayNoon,
        createdAt: dayNoon,
        updatedAt: dayNoon,
      },
      {
        id: differsStmtId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        entityId: quotesId,
        key: `quote-expiry-${suffix}`,
        kind: 'rule',
        title: 'Expired quotes cannot be accepted',
        statement: 'Customers cannot accept a quote after its expiry date.',
        scope: 'customer',
        intent: 'agreed',
        observed: 'differs',
        observedText: 'Public quote link still shows Accept after expiry.',
        risk: 'high',
        answeredByUserId: params.ownerUserId,
        answeredAt: dayNoon,
        issueId,
        createdAt: dayNoon,
        updatedAt: dayNoon,
      },
      ...questionIds.map((id, index) => ({
        id,
        tenantId: params.tenantId,
        projectId: params.projectId,
        entityId: index % 2 === 0 ? taxId : lateFeesId,
        key: `open-q-${index}-${suffix}`,
        kind: 'rule',
        title: `Open question ${index + 1}`,
        statement: `Proposed rule ${index + 1}.`,
        scope: 'customer',
        intent: index < 3 ? 'undecided' : 'proposed',
        observed: 'unknown',
        risk:
          index === 0
            ? 'critical'
            : index < 3
              ? 'high'
              : index < 5
                ? 'medium'
                : 'low',
        question: `Should policy ${index + 1} apply to existing invoices?`,
        recommendedAnswer: `Apply policy ${index + 1} to new invoices only.`,
        createdAt: dayNoon,
        updatedAt: dayNoon + BigInt(index),
      })),
    ],
  })

  // Passing verification proves the agreed statement (separate from reviewed state).
  await prisma.verification.create({
    data: {
      id: generateId('verification'),
      tenantId: params.tenantId,
      subjectType: 'statement',
      subjectId: agreedStmtId,
      kind: 'unit-test',
      name: 'late-fees.test.ts',
      status: 'passed',
      summary: 'All late fee grace period tests passed.',
      verifiedAt: dayNoon + 60n,
      createdAt: dayNoon + 60n,
      updatedAt: dayNoon + 60n,
    },
  })

  const unreadPageId = generateId('docsPage')
  await createSeedInternalDocsPage({
    id: unreadPageId,
    tenantId: params.tenantId,
    projectId: params.projectId,
    key: `component:legacy-badge-${suffix}`,
    unitKey: `component:./legacy-badge-${suffix}`,
    unitKind: 'component',
    unitStatus: 'verified',
    title: 'Legacy badge component',
    at: dayNoon,
  })

  const agentActor: KnowledgeActor = {
    kind: 'agent',
    userId: null,
    executionId: null,
    delegatedProjectId: null,
  }
  const change1 = await createBehaviourChange(
    agentActor,
    params.organizationId,
    params.projectId,
    {
      entity: lateFeesId,
      statement: agreedStmtId,
      category: 'changed',
      summary: 'Late fee grace period moved from 7 to 14 days.',
      before: '7 days after due date.',
      after: '14 days after due date.',
      risk: 'low', // Server must raise this to high + needsReview: true!
      needsReview: false,
      pullRequest: 'https://github.com/876/invoice/pull/412',
      issueId,
    }
  )
  if (change1.error || !change1.data) {
    throw new Error(change1.error?.message ?? 'Failed to seed behaviour change')
  }
  await prisma.behaviourChange.update({
    where: { id: change1.data.id },
    data: { createdAt: dayNoon, updatedAt: dayNoon },
  })

  const inbox = await sendDailyReviewInboxForUser({
    organizationId: params.organizationId,
    tenantId: params.tenantId,
    userId: params.ownerUserId,
    date,
  })

  const ownerActor: KnowledgeActor = {
    kind: 'person',
    userId: params.ownerUserId,
    executionId: null,
    delegatedProjectId: null,
  }
  const reviewRes = await getDailyReview(ownerActor, params.organizationId, {
    date,
    project: params.projectId,
  })
  if (reviewRes.error || !reviewRes.data) {
    throw new Error(reviewRes.error?.message ?? 'Failed to load seeded review')
  }

  return {
    date,
    projectId: params.projectId,
    entityIds: { lateFees: lateFeesId, tax: taxId, quotes: quotesId },
    changeIds: [change1.data.id],
    questionStatementIds: questionIds,
    differsStatementId: differsStmtId,
    unreadPageId,
    inboxNotificationId: inbox.notificationId,
    review: reviewRes.data,
  }
}
