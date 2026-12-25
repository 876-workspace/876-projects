import type { ActivityFilter } from '@876/projects/activity-kinds'
import { getPostDisplayTitle } from '@876/projects/post-display-title'
import { prisma } from '../../db/index.js'
import { decodeActivityCursor } from './activity.serializers.js'
import type { ActivitySourceRow } from './activity.serializers.js'

export type ActivityScope = {
  tenantId: string
  /** Undefined reads every project; an empty list reads none. */
  projectIds?: readonly string[]
  /** Teams whose Issues the caller may read; undefined reads every Team. */
  readableTeamIds?: readonly string[]
}

export type ActivityPage = {
  limit: number
  cursor?: string
  kind?: ActivityFilter
  actor?: string
}

type CursorBound = {
  createdAt: bigint
  id: string
}

function cursorWhere(cursor: string | undefined): CursorBound | null {
  if (!cursor) return null
  return decodeActivityCursor(cursor)
}

const pageOrder = [{ createdAt: 'desc' }, { id: 'desc' }] as const

export async function listActivity(
  scope: ActivityScope,
  page: ActivityPage
): Promise<ActivitySourceRow[]> {
  const bound = cursorWhere(page.cursor)
  const take = page.limit + 1
  const { tenantId, projectIds, readableTeamIds } = scope
  const { kind = 'all', actor } = page
  const inProjects = projectIds ? { in: [...projectIds] } : undefined
  const issueScope = {
    ...(inProjects ? { projectId: inProjects } : {}),
    ...(readableTeamIds
      ? {
          OR: [{ teamId: null }, { teamId: { in: [...readableTeamIds] } }],
        }
      : {}),
  }

  /** A row's id carries its source, so the cursor can compare across tables. */
  function sourceBound(prefix: string) {
    if (!bound) return {}
    const comparison = prefix.localeCompare(bound.id.split(':')[0] + ':')
    return {
      OR: [
        { createdAt: { lt: bound.createdAt } },
        ...(bound.id.startsWith(prefix)
          ? [
              {
                createdAt: bound.createdAt,
                id: { lt: bound.id.slice(prefix.length) },
              },
            ]
          : comparison < 0
            ? [{ createdAt: bound.createdAt }]
            : []),
      ],
    }
  }

  // Goal and timesheet events carry no agent attribution, and a comment is
  // never a change: a filter that cannot match a source does not read it.
  const changes = kind !== 'comments' && kind !== 'agents'
  const byActor = actor ? { actorUserId: actor } : {}

  const issueEvents =
    kind === 'comments'
      ? []
      : await prisma.issueEvent.findMany({
          where: {
            tenantId,
            ...(inProjects || readableTeamIds ? { issue: issueScope } : {}),
            ...(kind === 'agents' ? { actorType: 'agent' } : {}),
            AND: [
              sourceBound('issue-event:'),
              actor ? { OR: [{ actorUserId: actor }, { actorId: actor }] } : {},
            ],
          },
          include: { issue: { select: { identifier: true, title: true } } },
          orderBy: [...pageOrder],
          take,
        })

  const commentGoalEvent = { type: { startsWith: 'comment-' } }
  const goalEvents =
    kind === 'agents'
      ? []
      : await prisma.goalEvent.findMany({
          where: {
            tenantId,
            ...(inProjects ? { goal: { projectId: inProjects } } : {}),
            ...byActor,
            ...(kind === 'comments' ? commentGoalEvent : {}),
            ...(kind === 'changes' ? { NOT: commentGoalEvent } : {}),
            ...sourceBound('goal-event:'),
          },
          include: { goal: { select: { name: true } } },
          orderBy: [...pageOrder],
          take,
        })

  const timesheetEvents = !changes
    ? []
    : await prisma.timesheetEvent.findMany({
        where: {
          tenantId,
          ...(inProjects
            ? { timesheet: { entries: { some: { projectId: inProjects } } } }
            : {}),
          ...byActor,
          ...sourceBound('timesheet-event:'),
        },
        orderBy: [...pageOrder],
        take,
      })

  // Automation is the system acting: no person or agent filter matches it.
  let automationRuns: Awaited<ReturnType<typeof listAutomationRuns>> = []
  if (changes && !actor)
    automationRuns = await listAutomationRuns(
      tenantId,
      projectIds,
      readableTeamIds,
      sourceBound('automation-run:'),
      take
    )

  const comments =
    kind === 'changes' || !page.kind
      ? []
      : await prisma.comment.findMany({
          where: {
            tenantId,
            deletedAt: null,
            issue: { ...issueScope, deletedAt: null },
            ...(kind === 'agents' ? { actorType: 'agent' } : {}),
            AND: [
              sourceBound('comment:'),
              actor
                ? { OR: [{ authorUserId: actor }, { actorId: actor }] }
                : {},
            ],
          },
          include: { issue: { select: { identifier: true, title: true } } },
          orderBy: [...pageOrder],
          take,
        })

  const postFilter =
    kind === 'changes'
      ? null
      : {
          ...(actor ? { authorUserId: actor } : {}),
          ...(kind === 'agents'
            ? { actor: { path: ['kind'], equals: 'agent' } }
            : {}),
        }
  const [postRoots, postReplies] = postFilter
    ? await Promise.all([
        prisma.discussion.findMany({
          where: {
            tenantId,
            ...(inProjects ? { projectId: inProjects } : {}),
            deletedAt: null,
            ...postFilter,
            ...sourceBound('post:'),
          },
          orderBy: [...pageOrder],
          take,
        }),
        prisma.discussionPost.findMany({
          where: {
            tenantId,
            deletedAt: null,
            discussion: {
              deletedAt: null,
              ...(inProjects ? { projectId: inProjects } : {}),
            },
            ...postFilter,
            ...sourceBound('reply:'),
          },
          include: {
            discussion: {
              select: { id: true, projectId: true, title: true, body: true },
            },
          },
          orderBy: [...pageOrder],
          take,
        }),
      ])
    : [[], []]
  const rows: ActivitySourceRow[] = [
    ...comments.map((comment): ActivitySourceRow => ({
      id: `comment:${comment.id}`,
      kind: 'comment',
      subjectType: 'work-item',
      subjectId: comment.issueId,
      actorUserId: comment.authorUserId,
      ...(comment.actorType === 'agent' && comment.actorId
        ? { actor: { kind: 'agent', executionId: comment.actorId } }
        : {}),
      type: 'comment.added',
      fromValue: null,
      toValue: null,
      createdAt: comment.createdAt,
      subjectLabel: `${comment.issue.identifier} · ${comment.issue.title}`,
      href: `/issues/${encodeURIComponent(comment.issue.identifier)}#comment-${comment.id}`,
    })),
    ...postRoots.map((post): ActivitySourceRow => ({
      id: `post:${post.id}`,
      kind: 'post',
      subjectType: 'discussion',
      subjectId: post.id,
      actorUserId: post.authorUserId,
      actor: post.actor,
      type: 'posted',
      fromValue: null,
      toValue: null,
      createdAt: post.createdAt,
      subjectLabel: getPostDisplayTitle(post),
      href: `/projects/${encodeURIComponent(post.projectId)}/posts/${encodeURIComponent(post.id)}`,
    })),
    ...postReplies.map((reply): ActivitySourceRow => ({
      id: `reply:${reply.id}`,
      kind: 'reply',
      subjectType: 'discussion',
      subjectId: reply.discussionId,
      actorUserId: reply.authorUserId,
      actor: reply.actor,
      type: 'replied-to-post',
      fromValue: null,
      toValue: null,
      createdAt: reply.createdAt,
      subjectLabel: getPostDisplayTitle(reply.discussion),
      href: `/projects/${encodeURIComponent(reply.discussion.projectId)}/posts/${encodeURIComponent(reply.discussionId)}`,
    })),
    ...issueEvents.map((event): ActivitySourceRow => ({
      id: `issue-event:${event.id}`,
      kind: 'issue-event',
      subjectType: 'work-item',
      subjectId: event.issueId,
      actorUserId: event.actorUserId,
      type: event.type,
      fromValue: event.fromValue,
      toValue: event.toValue,
      createdAt: event.createdAt,
      ...(event.issue
        ? {
            subjectLabel: `${event.issue.identifier} · ${event.issue.title}`,
            href: `/issues/${encodeURIComponent(event.issue.identifier)}`,
          }
        : {}),
    })),
    ...goalEvents.map((event): ActivitySourceRow => ({
      id: `goal-event:${event.id}`,
      kind: 'goal-event',
      subjectType: 'goal',
      subjectId: event.goalId,
      actorUserId: event.actorUserId,
      type: event.type,
      fromValue: event.fromValue,
      toValue: event.toValue,
      createdAt: event.createdAt,
      ...(event.goal
        ? {
            subjectLabel: event.goal.name,
            href: `/goals/${encodeURIComponent(event.goalId)}`,
          }
        : {}),
    })),
    ...timesheetEvents.map((event): ActivitySourceRow => ({
      id: `timesheet-event:${event.id}`,
      kind: 'timesheet-event',
      subjectType: 'timesheet',
      subjectId: event.timesheetId,
      actorUserId: event.actorUserId,
      type: 'status-changed',
      fromValue: event.fromStatus,
      toValue: event.toStatus,
      createdAt: event.createdAt,
    })),
    ...automationRuns.map((run): ActivitySourceRow => ({
      id: `automation-run:${run.id}`,
      kind: 'automation-run',
      subjectType: run.event.subjectType,
      subjectId: run.event.subjectId,
      actorUserId: null,
      type: run.status,
      fromValue: null,
      toValue: null,
      createdAt: run.createdAt,
    })),
  ]

  rows.sort((left, right) => {
    const leftAt = Number(left.createdAt)
    const rightAt = Number(right.createdAt)
    if (rightAt !== leftAt) return rightAt - leftAt
    return right.id < left.id ? -1 : right.id > left.id ? 1 : 0
  })
  // Each source read up to one extra row, which says whether a page follows.
  return rows.slice(0, take)
}

async function listAutomationRuns(
  tenantId: string,
  projectIds: readonly string[] | undefined,
  readableTeamIds: readonly string[] | undefined,
  bound: object,
  take: number
) {
  // A run names its subject only by id, so another Team's Issues are
  // excluded by listing them.
  const hidden = readableTeamIds
    ? await prisma.issue.findMany({
        where: { tenantId, teamId: { notIn: [...readableTeamIds] } },
        select: { id: true },
      })
    : []
  let where: Record<string, unknown> = { tenantId, ...bound }
  if (projectIds) {
    const issues = await prisma.issue.findMany({
      where: { tenantId, projectId: { in: [...projectIds] }, deletedAt: null },
      select: { id: true },
    })
    where = {
      ...where,
      event: {
        OR: [
          { subjectType: 'project', subjectId: { in: [...projectIds] } },
          {
            subjectType: 'work-item',
            subjectId: { in: issues.map((issue) => issue.id) },
          },
        ],
      },
    }
  }
  return prisma.automationRun.findMany({
    where: hidden.length
      ? {
          ...where,
          NOT: {
            event: {
              subjectType: 'work-item',
              subjectId: { in: hidden.map((issue) => issue.id) },
            },
          },
        }
      : where,
    include: { event: { select: { subjectType: true, subjectId: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
  })
}
