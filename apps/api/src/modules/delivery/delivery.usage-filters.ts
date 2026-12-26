/**
 * Turns the filters of a usage query into ids. A record that does not exist
 * and one that the viewer may not read give the same answer: not found.
 */
import type { UsageSummaryQuery } from '@876/projects'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  canSee,
  canSeeMoney,
  type UsageMoneyViewer,
} from './delivery.fleet-access.js'
import type { ServiceResult } from './delivery.service.js'
import type { UsageScope } from './delivery.usage-aggregate.js'

type Reader = {
  tenantId: string
  /** Projects that the viewer may read; undefined means every project. */
  projectIds?: string[]
  money: UsageMoneyViewer
}

/** Whether the viewer may know an account by its name. */
export const canNameAccount = (
  viewer: UsageMoneyViewer,
  account: { ownerUserId: string | null; visibility: string }
) =>
  canSeeMoney(viewer, account) ||
  // Without a person this is not a service here, but a viewer nobody named.
  canSee({ userId: viewer.userId ?? '' }, account)

const inProjects = (projectIds?: string[]) =>
  projectIds ? { projectId: { in: projectIds } } : {}

type Found = { id: string }[]

/** The one record that a filter names. */
function only(
  rows: Found,
  notFound: Parameters<typeof getError>[0]
): ServiceResult<string> {
  const exact = rows[0]
  if (!exact) return { data: null, error: getError(notFound) }
  if (rows.length > 1)
    return { data: null, error: getError('projects/usage-filter-ambiguous') }
  return { data: exact.id, error: null }
}

/** An id wins over a key, so that a key can never hide a record. */
const preferId = <T extends { id: string }>(rows: T[], ref: string) => {
  const byId = rows.filter((row) => row.id === ref)
  return byId.length > 0 ? byId : rows
}

export async function resolveUsageScope(
  reader: Reader,
  query: UsageSummaryQuery
): Promise<ServiceResult<UsageScope>> {
  const { tenantId, projectIds, money } = reader
  const readable = (projectId: string | null) =>
    !projectIds || (projectId !== null && projectIds.includes(projectId))
  const scope: UsageScope = {
    projectIds,
    descendants: query.descendants !== 'exclude',
    role: query.role,
  }

  const { projectId } = query
  if (projectId) {
    if (!readable(projectId))
      return { data: null, error: getError('projects/project-not-found') }
    scope.projectId = projectId
  }

  if (query.runId) {
    const run = await prisma.run.findFirst({
      where: { tenantId, id: query.runId, ...inProjects(projectIds) },
      select: { id: true },
    })
    if (!run) return { data: null, error: getError('projects/run-not-found') }
    scope.runId = run.id
  }

  if (query.issueId) {
    const ref = query.issueId
    const issues = await prisma.issue.findMany({
      where: { tenantId, OR: [{ id: ref }, { identifier: ref.toUpperCase() }] },
      select: { id: true, projectId: true },
      take: 2,
    })
    const issue = only(
      // An Issue without a project belongs to the whole organization.
      preferId(issues, ref).filter(
        (row) => row.projectId === null || readable(row.projectId)
      ),
      'projects/issue-not-found'
    )
    if (issue.error) return issue
    scope.issueId = issue.data
  }

  if (query.goalId) {
    const goal = await prisma.goal.findFirst({
      where: { tenantId, id: query.goalId, ...inProjects(projectIds) },
      select: { id: true },
    })
    if (!goal) return { data: null, error: getError('projects/goal-not-found') }
    scope.goalId = goal.id
  }

  if (query.planId) {
    const ref = query.planId
    const plans = await prisma.plan.findMany({
      where: {
        tenantId,
        OR: [{ id: ref }, { key: ref }],
        AND: [inProjects(projectIds), projectId ? { projectId } : {}],
      },
      select: { id: true },
    })
    const plan = only(preferId(plans, ref), 'projects/plan-not-found')
    if (plan.error) return plan
    scope.planId = plan.data
  }

  if (query.phaseId) {
    const ref = query.phaseId
    const phases = await prisma.planPhase.findMany({
      where: {
        tenantId,
        ...inProjects(projectIds),
        OR: [
          { id: ref },
          ...(scope.planId && /^\d{1,6}$/.test(ref)
            ? [{ planId: scope.planId, number: Number(ref) }]
            : []),
        ],
      },
      select: { id: true },
    })
    const phase = only(preferId(phases, ref), 'projects/plan-phase-not-found')
    if (phase.error) return phase
    scope.phaseId = phase.data
  }

  if (query.briefId) {
    const ref = query.briefId
    const { planId, phaseId, runId } = scope
    const briefs = await prisma.brief.findMany({
      where: {
        tenantId,
        AND: [
          {
            OR: [
              { id: ref },
              {
                key: ref,
                AND: [
                  planId
                    ? { OR: [{ phase: { planId } }, { run: { planId } }] }
                    : {},
                  phaseId ? { phaseId } : {},
                  runId ? { runId } : {},
                  projectId
                    ? { OR: [{ run: { projectId } }, { phase: { projectId } }] }
                    : {},
                ],
              },
            ],
          },
          projectIds
            ? {
                OR: [
                  { run: inProjects(projectIds) },
                  { runId: null, phase: inProjects(projectIds) },
                ],
              }
            : {},
        ],
      },
      select: { id: true },
      take: 3,
    })
    const brief = only(preferId(briefs, ref), 'projects/brief-not-found')
    if (brief.error) return brief
    scope.briefId = brief.data
  }

  if (query.executionId) {
    const execution = await prisma.execution.findFirst({
      where: { tenantId, id: query.executionId, run: inProjects(projectIds) },
      select: { id: true },
    })
    if (!execution)
      return { data: null, error: getError('projects/execution-not-found') }
    scope.executionId = execution.id
  }

  if (query.sessionId) {
    const session = await prisma.harnessSession.findFirst({
      where: {
        tenantId,
        id: query.sessionId,
        ...(projectIds
          ? {
              OR: [
                inProjects(projectIds),
                {
                  projectId: null,
                  executions: { some: { run: inProjects(projectIds) } },
                },
              ],
            }
          : {}),
      },
      select: { id: true },
    })
    if (!session)
      return {
        data: null,
        error: getError('projects/harness-session-not-found'),
      }
    scope.sessionId = session.id
  }

  if (query.accountId) {
    const account = await prisma.account.findFirst({
      where: { tenantId, id: query.accountId },
      select: { id: true, ownerUserId: true, visibility: true },
    })
    if (!account || !canNameAccount(money, account))
      return { data: null, error: getError('projects/account-not-found') }
    scope.accountId = account.id
  }
  return { data: scope, error: null }
}
