import { prisma } from '../../db/index.js'
import { listPageProjects } from '../docs/index.js'
import { listPlanProjects } from '../plans/index.js'
import type { AccessibleProjectScope } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'

const ORG_WIDE_NOTIFICATION_SUBJECTS = new Set([
  'daily-review',
  'daily_review',
  'initiative',
  'team',
  'organization',
  'tenant',
  'user',
])

async function notificationProjectIds(
  tenantId: string,
  items: ReadonlyArray<{
    subjectType?: string | null
    subjectId?: string | null
  }>
): Promise<Map<string, string | null>> {
  const byKey = new Map<string, string | null>()
  const issueIds: string[] = []
  const commentIds: string[] = []
  const discussionIds: string[] = []
  const discussionPostIds: string[] = []
  const statusUpdateIds: string[] = []
  const statusUpdateCommentIds: string[] = []
  const runIds: string[] = []
  const executionIds: string[] = []
  const briefIds: string[] = []
  const planIds: string[] = []
  const decisionIds: string[] = []
  const goalIds: string[] = []
  const docsPageIds: string[] = []
  const releaseIds: string[] = []
  for (const item of items) {
    if (!item.subjectType || !item.subjectId) continue
    const key = `${item.subjectType}:${item.subjectId}`
    switch (item.subjectType) {
      case 'project':
        byKey.set(key, item.subjectId)
        break
      case 'issue':
      case 'work-item':
        issueIds.push(item.subjectId)
        break
      case 'comment':
      case 'issue_comment':
        commentIds.push(item.subjectId)
        break
      case 'discussion':
        discussionIds.push(item.subjectId)
        break
      case 'discussion_post':
        discussionPostIds.push(item.subjectId)
        break
      case 'status_update':
      case 'status-update':
        statusUpdateIds.push(item.subjectId)
        break
      case 'status_update_comment':
        statusUpdateCommentIds.push(item.subjectId)
        break
      case 'run':
        runIds.push(item.subjectId)
        break
      case 'execution':
        executionIds.push(item.subjectId)
        break
      case 'brief':
        briefIds.push(item.subjectId)
        break
      case 'plan':
        planIds.push(item.subjectId)
        break
      case 'decision':
        decisionIds.push(item.subjectId)
        break
      case 'goal':
        goalIds.push(item.subjectId)
        break
      case 'docs_page':
      case 'docs-page':
      case 'doc':
        docsPageIds.push(item.subjectId)
        break
      case 'release':
        releaseIds.push(item.subjectId)
        break
      default:
        break
    }
  }
  const [
    issues,
    comments,
    discussions,
    discussionPosts,
    statusUpdates,
    statusUpdateComments,
    runs,
    executions,
    briefs,
    plans,
    decisions,
    goals,
    docsPages,
    releases,
  ] = await Promise.all([
    issueIds.length && prisma.issue?.findMany
      ? prisma.issue.findMany({
          where: { tenantId, id: { in: issueIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    commentIds.length && prisma.comment?.findMany
      ? prisma.comment.findMany({
          where: { tenantId, id: { in: commentIds } },
          select: { id: true, issue: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    discussionIds.length && prisma.discussion?.findMany
      ? prisma.discussion.findMany({
          where: { tenantId, id: { in: discussionIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    discussionPostIds.length && prisma.discussionPost?.findMany
      ? prisma.discussionPost.findMany({
          where: { tenantId, id: { in: discussionPostIds } },
          select: { id: true, discussion: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    statusUpdateIds.length && prisma.statusUpdate?.findMany
      ? prisma.statusUpdate.findMany({
          where: { tenantId, id: { in: statusUpdateIds } },
          select: { id: true, subjectType: true, subjectId: true },
        })
      : Promise.resolve([]),
    statusUpdateCommentIds.length && prisma.statusUpdateComment?.findMany
      ? prisma.statusUpdateComment.findMany({
          where: { tenantId, id: { in: statusUpdateCommentIds } },
          select: {
            id: true,
            update: { select: { subjectType: true, subjectId: true } },
          },
        })
      : Promise.resolve([]),
    runIds.length && prisma.run?.findMany
      ? prisma.run.findMany({
          where: { tenantId, id: { in: runIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    executionIds.length && prisma.execution?.findMany
      ? prisma.execution.findMany({
          where: { tenantId, id: { in: executionIds } },
          select: { id: true, run: { select: { projectId: true } } },
        })
      : Promise.resolve([]),
    briefIds.length && prisma.brief?.findMany
      ? prisma.brief.findMany({
          where: { tenantId, id: { in: briefIds } },
          select: {
            id: true,
            run: { select: { projectId: true } },
            phase: { select: { projectId: true } },
          },
        })
      : Promise.resolve([]),
    listPlanProjects(tenantId, planIds),
    decisionIds.length && prisma.decision?.findMany
      ? prisma.decision.findMany({
          where: { tenantId, id: { in: decisionIds } },
          select: {
            id: true,
            projectId: true,
            run: { select: { projectId: true } },
            phase: { select: { projectId: true } },
          },
        })
      : Promise.resolve([]),
    goalIds.length && prisma.goal?.findMany
      ? prisma.goal.findMany({
          where: { tenantId, id: { in: goalIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
    listPageProjects(tenantId, docsPageIds),
    releaseIds.length && prisma.release?.findMany
      ? prisma.release.findMany({
          where: { tenantId, id: { in: releaseIds } },
          select: { id: true, projectId: true },
        })
      : Promise.resolve([]),
  ])
  for (const row of issues) {
    byKey.set(`issue:${row.id}`, row.projectId)
    byKey.set(`work-item:${row.id}`, row.projectId)
  }
  for (const row of comments) {
    byKey.set(`comment:${row.id}`, row.issue?.projectId ?? null)
    byKey.set(`issue_comment:${row.id}`, row.issue?.projectId ?? null)
  }
  for (const row of discussions)
    byKey.set(`discussion:${row.id}`, row.projectId)
  for (const row of discussionPosts)
    byKey.set(`discussion_post:${row.id}`, row.discussion?.projectId ?? null)
  for (const row of statusUpdates) {
    const pid = row.subjectType === 'project' ? row.subjectId : null
    byKey.set(`status_update:${row.id}`, pid)
    byKey.set(`status-update:${row.id}`, pid)
  }
  for (const row of statusUpdateComments) {
    const pid =
      row.update?.subjectType === 'project' ? row.update.subjectId : null
    byKey.set(`status_update_comment:${row.id}`, pid)
  }
  for (const row of runs) byKey.set(`run:${row.id}`, row.projectId)
  for (const row of executions)
    byKey.set(`execution:${row.id}`, row.run?.projectId ?? null)
  for (const row of briefs)
    byKey.set(
      `brief:${row.id}`,
      row.run?.projectId ?? row.phase?.projectId ?? null
    )
  for (const row of plans) byKey.set(`plan:${row.id}`, row.projectId)
  for (const row of decisions)
    byKey.set(
      `decision:${row.id}`,
      row.projectId ?? row.run?.projectId ?? row.phase?.projectId ?? null
    )
  for (const row of goals) byKey.set(`goal:${row.id}`, row.projectId)
  for (const row of docsPages) {
    byKey.set(`docs_page:${row.id}`, row.projectId)
    byKey.set(`docs-page:${row.id}`, row.projectId)
    byKey.set(`doc:${row.id}`, row.projectId)
  }
  for (const row of releases) byKey.set(`release:${row.id}`, row.projectId)
  return byKey
}

/** Which of some notifications are about nothing hidden from the reader. */
export async function notificationVisibleInScope(
  organizationId: string,
  scope: AccessibleProjectScope | null,
  items: ReadonlyArray<{
    subjectType?: string | null
    subjectId?: string | null
  }>
): Promise<Set<number>> {
  const allowed = new Set<number>()
  if (!scope || scope.unrestricted || items.length === 0) {
    for (let i = 0; i < items.length; i++) allowed.add(i)
    return allowed
  }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return allowed
  const projectByKey = await notificationProjectIds(tenant.id, items)
  items.forEach((item, index) => {
    if (!item.subjectType || !item.subjectId) {
      allowed.add(index)
      return
    }
    if (ORG_WIDE_NOTIFICATION_SUBJECTS.has(item.subjectType)) {
      allowed.add(index)
      return
    }
    const key = `${item.subjectType}:${item.subjectId}`
    // Fail closed when a project-owned or unknown subject cannot be resolved
    // (for example a deleted private issue or newly-added subject type).
    if (!projectByKey.has(key)) {
      return
    }
    const projectId = projectByKey.get(key)
    if (!projectId || scope.readableIds.has(projectId)) {
      allowed.add(index)
    }
  })
  return allowed
}
