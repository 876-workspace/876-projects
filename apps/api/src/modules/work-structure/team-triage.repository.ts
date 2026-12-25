import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

const visibleNow = (now: bigint): Prisma.IssueTriageWhereInput => ({
  // A snooze hides the item only until its wake time, or until the scheduler wakes it.
  OR: [
    { snoozedUntil: null },
    { snoozedUntil: { lte: now } },
    { wokenAt: { not: null } },
  ],
})

const inInbox = (
  tenantId: string,
  teamId: string | Prisma.StringFilter
): Prisma.IssueTriageWhereInput => ({
  tenantId,
  resolvedAt: null,
  issue: {
    teamId,
    deletedAt: null,
    archivedAt: null,
    workflowState: { category: 'triage' },
  },
})

/** Issues that wait in the triage of some Teams right now. */
export const openTriageIssues = (
  tenantId: string,
  teamIds: string[],
  now: bigint
): Prisma.IssueWhereInput => ({
  tenantId,
  teamId: { in: teamIds },
  deletedAt: null,
  archivedAt: null,
  workflowState: { category: 'triage' },
  triage: { is: { resolvedAt: null, ...visibleNow(now) } },
})

export function getTeamTriageConfig(tenantId: string, teamId: string) {
  return prisma.team.findFirst({
    where: { tenantId, id: teamId },
    select: {
      triageEnabled: true,
      triageOwnerUserId: true,
      triageRotationUserIds: true,
    },
  })
}

export function upsertEntry(row: {
  issueId: string
  tenantId: string
  teamId: string
  source: string
  enteredAt: bigint
}) {
  return prisma.issueTriage.upsert({
    where: { issueId: row.issueId },
    create: row,
    update: {},
  })
}

const itemSelect = {
  issueId: true,
  teamId: true,
  source: true,
  enteredAt: true,
  snoozedUntil: true,
  issue: {
    select: {
      identifier: true,
      title: true,
      summary: true,
      priority: true,
      creatorUserId: true,
      assigneeUserId: true,
      projectId: true,
    },
  },
} satisfies Prisma.IssueTriageSelect

export function listEntries(
  tenantId: string,
  teamId: string,
  now: bigint,
  limit: number
) {
  return prisma.issueTriage.findMany({
    where: { AND: [inInbox(tenantId, teamId), visibleNow(now)] },
    orderBy: [{ enteredAt: 'asc' }, { issueId: 'asc' }],
    take: limit,
    select: itemSelect,
  })
}

export function countEntries(tenantId: string, teamId: string, now: bigint) {
  return prisma.issueTriage.count({
    where: { AND: [inInbox(tenantId, teamId), visibleNow(now)] },
  })
}

/** `countEntries` for several Teams in one query; a Team with nothing is absent. */
export function countEntriesByTeam(
  tenantId: string,
  teamIds: string[],
  now: bigint
) {
  return prisma.issueTriage.groupBy({
    by: ['teamId'],
    where: {
      AND: [inInbox(tenantId, { in: teamIds }), visibleNow(now)],
    },
    _count: { _all: true },
  })
}

export function findOpenEntry(
  tenantId: string,
  teamId: string,
  issueId: string
) {
  return prisma.issueTriage.findFirst({
    where: { ...inInbox(tenantId, teamId), issueId },
    select: { issueId: true },
  })
}

export function findEntryByIssue(issueId: string) {
  return prisma.issueTriage.findUnique({
    where: { issueId },
    select: { source: true, teamId: true, resolvedAt: true },
  })
}

export function resolveEntry(
  issueId: string,
  resolution: 'accepted' | 'declined' | 'duplicate',
  now: bigint
) {
  return prisma.issueTriage.updateMany({
    where: { issueId },
    data: { resolution, resolvedAt: now, snoozedUntil: null, wokenAt: null },
  })
}

export function snoozeEntry(
  issueId: string,
  until: bigint,
  userId: string | null
) {
  return prisma.issueTriage.updateMany({
    where: { issueId, resolvedAt: null },
    data: { snoozedUntil: until, snoozedByUserId: userId, wokenAt: null },
  })
}

export function findDueSnoozes(now: bigint, limit: number) {
  return prisma.issueTriage.findMany({
    where: {
      resolvedAt: null,
      wokenAt: null,
      snoozedUntil: { not: null, lte: now },
    },
    orderBy: [{ snoozedUntil: 'asc' }, { issueId: 'asc' }],
    take: limit,
    select: {
      issueId: true,
      tenantId: true,
      teamId: true,
      snoozedUntil: true,
      snoozedByUserId: true,
      issue: { select: { identifier: true, title: true } },
    },
  })
}

/** Claims a wake-up once; concurrent scheduler runs get a count of zero. */
export async function claimWake(
  issueId: string,
  snoozedUntil: bigint,
  now: bigint
) {
  const { count } = await prisma.issueTriage.updateMany({
    where: { issueId, resolvedAt: null, wokenAt: null, snoozedUntil },
    data: { wokenAt: now },
  })
  return count === 1
}

export function listAcceptStates(tenantId: string, teamId: string) {
  return prisma.workflowState.findMany({
    where: {
      tenantId,
      teamId,
      archivedAt: null,
      category: { in: ['backlog', 'unstarted', 'canceled'] },
    },
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
    select: { key: true, category: true, isDefault: true },
  })
}
