import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as repository from './reports.repository.js'
import * as vocabularyRepository from './reports.vocabulary-repository.js'
import type {
  VocabularyIssueRow,
  VocabularyMilestoneRow,
} from './reports.vocabulary-repository.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type VocabularyMetricsQuery = {
  projectId?: string
  since: number
  until: number
}

export type VocabularyMetricsWindow = { since: number; until: number }

export type VocabularyMetricsReport = {
  object: 'projects.vocabulary-metrics'
  window: VocabularyMetricsWindow
  scope: { tenantId: string; projectId: string | null }
  goals: { createdInWindow: number; windowTotalIssues: number }
  issues: { total: number; withMilestone: number; withoutMilestone: number }
  milestones: {
    total: number
    withZeroIssues: number
    withSingleIssue: number
    withMultipleIssues: number
  }
  cycles: {
    issuesWithCycle: number
    issuesWithoutCycle: number
    distinctCyclesAssigned: number
  }
  agentCorrections: {
    status: 'unavailable'
    reason: string
  }
}

const AGENT_CORRECTIONS_UNAVAILABLE_REASON =
  'IssueEvent and MilestoneEvent rows carry only actorUserId with no execution linkage, ' +
  'so agent structure correction counts cannot be derived reliably.'

function isLiveIssue(row: VocabularyIssueRow): boolean {
  return row.deletedAt === null || row.deletedAt === undefined
}

function isLiveMilestone(row: VocabularyMilestoneRow): boolean {
  return row.deletedAt === null || row.deletedAt === undefined
}

function createdInWindow(
  createdAt: bigint | number,
  window: VocabularyMetricsWindow
): boolean {
  const created = Number(createdAt)
  return created >= window.since && created < window.until
}

export function buildVocabularyMetrics(
  issues: VocabularyIssueRow[],
  milestones: VocabularyMilestoneRow[],
  window: VocabularyMetricsWindow
): Omit<VocabularyMetricsReport, 'object' | 'window' | 'scope'> {
  const liveIssues = issues.filter(isLiveIssue)
  const liveMilestones = milestones.filter(isLiveMilestone)

  const windowIssues = liveIssues.filter((issue) =>
    createdInWindow(issue.createdAt, window)
  )
  const goalsCreatedInWindow = windowIssues.filter(
    (issue) => issue.typeKey === 'goal'
  ).length

  const withMilestone = liveIssues.filter(
    (issue) => issue.milestoneId !== null
  ).length

  const issuesByMilestone = new Map<string, number>()
  for (const issue of liveIssues) {
    if (issue.milestoneId === null) continue
    issuesByMilestone.set(
      issue.milestoneId,
      (issuesByMilestone.get(issue.milestoneId) ?? 0) + 1
    )
  }
  let withZeroIssues = 0
  let withSingleIssue = 0
  let withMultipleIssues = 0
  for (const milestone of liveMilestones) {
    const count = issuesByMilestone.get(milestone.id) ?? 0
    if (count === 0) withZeroIssues += 1
    else if (count === 1) withSingleIssue += 1
    else withMultipleIssues += 1
  }

  const issuesWithCycle = liveIssues.filter(
    (issue) => issue.cycleId !== null
  ).length
  const distinctCyclesAssigned = new Set(
    liveIssues
      .map((issue) => issue.cycleId)
      .filter((cycleId) => cycleId !== null)
  ).size

  return {
    goals: {
      createdInWindow: goalsCreatedInWindow,
      windowTotalIssues: windowIssues.length,
    },
    issues: {
      total: liveIssues.length,
      withMilestone,
      withoutMilestone: liveIssues.length - withMilestone,
    },
    milestones: {
      total: liveMilestones.length,
      withZeroIssues,
      withSingleIssue,
      withMultipleIssues,
    },
    cycles: {
      issuesWithCycle,
      issuesWithoutCycle: liveIssues.length - issuesWithCycle,
      distinctCyclesAssigned,
    },
    agentCorrections: {
      status: 'unavailable',
      reason: AGENT_CORRECTIONS_UNAVAILABLE_REASON,
    },
  }
}

function checkWindow(query: VocabularyMetricsQuery): ProjectsError | null {
  if (!Number.isInteger(query.since) || query.since < 0) {
    return getError('projects/invalid-request', {
      param: 'since',
      description: 'since must be Unix seconds.',
    })
  }
  if (!Number.isInteger(query.until) || query.until <= query.since) {
    return getError('projects/invalid-request', {
      param: 'until',
      description: 'until must be after since.',
    })
  }
  return null
}

export async function getVocabularyMetrics(
  organizationId: string,
  query: VocabularyMetricsQuery
): Promise<ServiceResult<VocabularyMetricsReport>> {
  const windowError = checkWindow(query)
  if (windowError) return { data: null, error: windowError }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  return getVocabularyMetricsForTenant(tenant.id, query)
}

export async function getVocabularyMetricsForTenant(
  tenantId: string,
  query: VocabularyMetricsQuery
): Promise<ServiceResult<VocabularyMetricsReport>> {
  const windowError = checkWindow(query)
  if (windowError) return { data: null, error: windowError }

  let projectId: string | null = null
  if (query.projectId) {
    const project = await repository.retrieveReportProject(
      tenantId,
      query.projectId
    )
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
    projectId = project.id
  }

  // Aggregates only: linkage (milestoneId/cycleId) and creation timestamps
  // reuse the existing Issue/Milestone rows maintained through the
  // IssueEvent/MilestoneEvent pipeline. No new telemetry table, no raw
  // query logging, no provider calls.
  const [issues, milestones] = await Promise.all([
    vocabularyRepository.listVocabularyIssues(
      tenantId,
      projectId ? { projectId } : {}
    ),
    vocabularyRepository.listVocabularyMilestones(
      tenantId,
      projectId ? { projectId } : {}
    ),
  ])

  const window = { since: query.since, until: query.until }
  return {
    data: {
      object: 'projects.vocabulary-metrics',
      window,
      scope: { tenantId, projectId },
      ...buildVocabularyMetrics(issues, milestones, window),
    },
    error: null,
  }
}
