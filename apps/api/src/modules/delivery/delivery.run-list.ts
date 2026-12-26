import type { RunListItem } from '@876/projects/contracts'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  fromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveIssue } from '../issues/index.js'
import { listPlanIdsByRef } from '../plans/index.js'
import * as projects from '../projects/index.js'
import { TERMINAL_RUN_STATUSES } from './delivery.lifecycle.js'
import type { ListRunsQuery } from './delivery.schemas.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

type RunListPage = {
  items: RunListItem[]
  hasMore: boolean
  nextCursor: string | null
}

/**
 * The Runs of every project in `readable`, newest change first. `readable` is
 * undefined for a caller that may read all projects. A record of any other
 * project is not found, and no filter can reach its Runs.
 */
export async function listOrganizationRuns(
  organizationId: string,
  query: ListRunsQuery,
  readable: readonly string[] | undefined
): Promise<ServiceResult<RunListPage>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const tenantId = tenant.data.id
  const canRead = (projectId: string | null) =>
    !readable || (projectId !== null && readable.includes(projectId))
  const inScope = readable ? { projectId: { in: [...readable] } } : {}

  const filters: Prisma.RunWhereInput[] = []
  const issueFilters: Prisma.IssueWhereInput[] = [{ deletedAt: null }]

  let projectId: string | undefined
  if (query.project) {
    const project = await projects.resolveProject(tenantId, query.project)
    if (!project || !canRead(project.id))
      return { data: null, error: getError('projects/project-not-found') }
    projectId = project.id
    filters.push({ projectId })
  }
  if (query.issue) {
    const issue = await resolveIssue(tenantId, query.issue)
    if (!issue || !canRead(issue.projectId))
      return { data: null, error: getError('projects/issue-not-found') }
    filters.push({ issueId: issue.id })
  }
  if (query.goal) {
    // Goal keys are unique inside a project only, so a key can match several.
    const goals = await prisma.goal.findMany({
      where: {
        tenantId,
        deletedAt: null,
        OR: [{ id: query.goal }, { key: query.goal }],
        AND: [inScope, projectId ? { projectId } : {}],
      },
      select: { id: true },
    })
    if (!goals.length)
      return { data: null, error: getError('projects/goal-not-found') }
    issueFilters.push({ goalId: { in: goals.map((goal) => goal.id) } })
  }
  if (query.plan) {
    const planIds = await listPlanIdsByRef(
      tenantId,
      query.plan,
      projectId ? [projectId] : readable
    )
    if (!planIds.length)
      return { data: null, error: getError('projects/plan-not-found') }
    filters.push({ planId: { in: planIds } })
  }
  if (query.issueStatus)
    issueFilters.push({
      workflowState: { is: { category: query.issueStatus } },
    })
  if (query.status !== undefined) {
    const statuses = [query.status].flat()
    const named = statuses.filter((status) => status !== 'open')
    filters.push({
      OR: [
        { status: { in: named } },
        ...(statuses.includes('open')
          ? [{ status: { notIn: [...TERMINAL_RUN_STATUSES] } }]
          : []),
      ],
    })
  }
  if (query.createdBy) filters.push({ createdByUserId: query.createdBy })
  if (query.updatedBefore !== undefined)
    filters.push({ updatedAt: { lt: toDbUnixSeconds(query.updatedBefore) } })
  if (query.updatedSince !== undefined)
    filters.push({ updatedAt: { gte: toDbUnixSeconds(query.updatedSince) } })
  if (query.startingAfter) {
    const [seconds = '', ...rest] = query.startingAfter.split(':')
    const updatedAt = BigInt(seconds)
    filters.push({
      OR: [
        { updatedAt: { lt: updatedAt } },
        { updatedAt, id: { gt: rest.join(':') } },
      ],
    })
  }

  const rows = await prisma.run.findMany({
    where: {
      tenantId,
      // The Run and its Issue must both be readable: the row shows the Issue,
      // and an Issue can move away from the project of its Runs.
      ...inScope,
      issue: { is: { AND: [inScope, ...issueFilters] } },
      AND: filters,
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: query.limit + 1,
    select: {
      id: true,
      title: true,
      status: true,
      planId: true,
      updatedAt: true,
      issue: { select: { identifier: true, title: true, status: true } },
      project: { select: { key: true } },
    },
  })
  const page = rows.slice(0, query.limit)
  const sessions = await prisma.execution.groupBy({
    by: ['runId'],
    where: {
      tenantId,
      runId: { in: page.map((row) => row.id) },
      status: { in: ['queued', 'running'] },
    },
    _count: { _all: true },
  })
  const openSessions = new Map(
    sessions.map((entry) => [entry.runId, entry._count._all])
  )
  const hasMore = rows.length > page.length
  const last = page.at(-1)
  return {
    data: {
      items: page.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status as RunListItem['status'],
        issueKey: row.issue.identifier,
        issueTitle: row.issue.title,
        issueStatus: row.issue.status,
        projectKey: row.project.key,
        planId: row.planId,
        updatedAt: fromDbUnixSeconds(row.updatedAt),
        openSessions: openSessions.get(row.id) ?? 0,
      })),
      hasMore,
      nextCursor:
        hasMore && last ? `${last.updatedAt.toString()}:${last.id}` : null,
    },
    error: null,
  }
}
