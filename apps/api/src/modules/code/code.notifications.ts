import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'

const log = getLogger('code-notifications')

/** Review requests older than this are history, not news (first reconcile of an old PR). */
const FRESH_REVIEW_REQUEST_SECONDS = 7 * 24 * 60 * 60

export type NotifiablePullRequest = {
  id: string
  tenantId: string
  number: number
  state: string
  authorLogin: string | null
  authorIsBot: boolean
  headSha: string | null
  checksHeadSha: string | null
}

type Connection = { tenantId: string; fullName: string }

type Notice = {
  userId: string
  key: string
  kind: string
  title: string
  subjectType: string
  subjectId: string
}

const label = (c: Connection, pr: NotifiablePullRequest) =>
  `${c.fullName}#${pr.number}`

async function emit(tenantId: string, notices: Notice[]) {
  const seen = new Set<string>()
  const enabled = new Map<string, Set<string>>()
  for (const kind of new Set(notices.map((n) => n.kind)))
    enabled.set(
      kind,
      new Set(
        await automation.filterEnabledRecipients(
          tenantId,
          kind,
          notices.filter((n) => n.kind === kind).map((n) => n.userId)
        )
      )
    )
  for (const n of notices) {
    if (!enabled.get(n.kind)?.has(n.userId)) continue
    const dedupeKey = `${tenantId}:${n.key}:${n.userId}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    try {
      await automation.createNotificationRecord(tenantId, {
        userId: n.userId,
        kind: n.kind,
        title: n.title,
        subjectType: n.subjectType,
        subjectId: n.subjectId,
        dedupeKey,
        preferenceChecked: true,
      })
    } catch (error) {
      // An Inbox failure must never fail webhook processing.
      log.warn({
        msg: 'Code notification failed',
        tenantId,
        kind: n.kind,
        errorName: error instanceof Error ? error.name : 'unknown',
      })
    }
  }
}

async function userForLogin(tenantId: string, login: string | null) {
  if (!login) return null
  const link = await prisma.gitHubUserLink.findFirst({
    where: { tenantId, githubLogin: { equals: login, mode: 'insensitive' } },
    select: { userId: true },
  })
  return link?.userId ?? null
}

async function assigneesOf(tenantId: string, pullRequestId: string) {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: { tenantId, codePullRequestId: pullRequestId },
    select: { workItem: { select: { assigneeUserId: true } } },
    take: 50,
  })
  return [
    ...new Set(
      links.flatMap((l) =>
        l.workItem.assigneeUserId ? [l.workItem.assigneeUserId] : []
      )
    ),
  ]
}

/**
 * Inbox items for pull request events. Only transitions derived by
 * `derivePullRequestTriggers` plus fresh review requests notify; keys use the
 * PR, head SHA and state, never the delivery, so replays add nothing. Users
 * without a GitHub link simply receive nothing.
 */
export async function notifyPullRequestEvents(
  connection: Connection,
  pr: NotifiablePullRequest,
  triggers: readonly string[]
) {
  const notices: Notice[] = []
  const base = {
    subjectType: 'code-pull-request',
    subjectId: pr.id,
  }
  const name = label(connection, pr)
  const has = (t: string) => triggers.includes(`development.pull-request.${t}`)

  if (pr.state === 'open') {
    const cutoff = BigInt(nowUnixSeconds() - FRESH_REVIEW_REQUEST_SECONDS)
    const pending = await prisma.codePullRequestReviewer.findMany({
      where: {
        tenantId: pr.tenantId,
        pullRequestId: pr.id,
        kind: 'user',
        state: 'PENDING',
        bot: false,
        githubUserId: { not: null },
        stateAt: { gte: cutoff },
      },
      select: { githubUserId: true, stateAt: true },
      take: 50,
    })
    if (pending.length > 0) {
      const links = await prisma.gitHubUserLink.findMany({
        where: {
          tenantId: pr.tenantId,
          githubUserId: { in: pending.map((p) => p.githubUserId as string) },
        },
        select: { userId: true, githubUserId: true },
      })
      for (const request of pending) {
        const link = links.find((l) => l.githubUserId === request.githubUserId)
        if (!link) continue
        notices.push({
          ...base,
          userId: link.userId,
          key: `code.review-requested:${pr.id}:${request.stateAt}`,
          kind: 'code.review-requested',
          title: `Review requested on ${name}`,
        })
      }
    }
  }
  if (has('changes-requested')) {
    const author = pr.authorIsBot
      ? null
      : await userForLogin(pr.tenantId, pr.authorLogin)
    if (author)
      notices.push({
        ...base,
        userId: author,
        key: `code.changes-requested:${pr.id}:${pr.headSha ?? 'none'}`,
        kind: 'code.changes-requested',
        title: `Changes requested on ${name}`,
      })
  }
  if (has('checks-failed') && pr.checksHeadSha) {
    const author = pr.authorIsBot
      ? null
      : await userForLogin(pr.tenantId, pr.authorLogin)
    if (author)
      notices.push({
        ...base,
        userId: author,
        key: `code.checks-failed:${pr.id}:${pr.checksHeadSha}`,
        kind: 'code.checks-failed',
        title: `Required checks failed on ${name}`,
      })
  }
  if (has('merged'))
    for (const userId of await assigneesOf(pr.tenantId, pr.id))
      notices.push({
        ...base,
        userId,
        key: `code.merged:${pr.id}`,
        kind: 'code.merged',
        title: `${name} was merged`,
      })
  if (notices.length > 0) await emit(pr.tenantId, notices)
}

/**
 * Admins for GitHub configuration are an internal-key concept, so the audience
 * is the people who administer it here: those who linked GitHub users and the
 * leads of Projects configured for GitHub.
 */
export async function notifyIntegrationDisconnected(input: {
  tenantId: string
  installationId: string
  state: 'suspended' | 'removed'
  at: number
}) {
  const [linkers, configs] = await Promise.all([
    prisma.gitHubUserLink.findMany({
      where: { tenantId: input.tenantId },
      select: { createdBy: true },
      distinct: ['createdBy'],
      take: 50,
    }),
    prisma.gitHubProjectConfig.findMany({
      where: { tenantId: input.tenantId },
      select: { projectId: true },
      take: 200,
    }),
  ])
  const leads = await prisma.project.findMany({
    where: {
      tenantId: input.tenantId,
      id: { in: configs.map((c) => c.projectId) },
      leadUserId: { not: null },
    },
    select: { leadUserId: true },
    take: 200,
  })
  const admins = new Set<string>([
    ...linkers.map((l) => l.createdBy).filter((u) => u && u !== 'system'),
    ...leads.flatMap((p) => (p.leadUserId ? [p.leadUserId] : [])),
  ])
  await emit(
    input.tenantId,
    [...admins].map((userId) => ({
      userId,
      key: `code.integration-disconnected:${input.installationId}:${input.state}:${input.at}`,
      kind: 'code.integration-disconnected',
      title:
        input.state === 'removed'
          ? 'GitHub integration was uninstalled'
          : 'GitHub integration was suspended',
      subjectType: 'github-installation',
      subjectId: input.installationId,
    }))
  )
}
