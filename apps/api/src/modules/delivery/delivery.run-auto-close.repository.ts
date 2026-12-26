import type { RunStatus } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { OPEN_COMPLETION_BRIEF_STATUSES } from './delivery.completion.js'
import { TERMINAL_RUN_STATUSES } from './delivery.lifecycle.js'

const openRun = { status: { notIn: [...TERMINAL_RUN_STATUSES] } }
const RUNNING = ['queued', 'running']
const PHASE_STEP_KEY = /^phase-(\d+)$/

/**
 * What D01 asks about one Run. A step names an Issue through its plan phase, a
 * Brief through its phase or the Issue its own execution was given.
 */
export async function readRunClosureFacts(tenantId: string, runId: string) {
  const run = await prisma.run.findFirst({
    where: { tenantId, id: runId },
    select: {
      status: true,
      projectId: true,
      planId: true,
      issue: {
        select: {
          id: true,
          identifier: true,
          completedAt: true,
          canceledAt: true,
        },
      },
      steps: { select: { id: true, key: true, sourceRef: true } },
      briefs: { select: { id: true, status: true, phaseId: true } },
      executions: {
        select: {
          id: true,
          status: true,
          briefId: true,
          stepId: true,
          assignedIssueId: true,
        },
      },
    },
  })
  if (!run) return null

  const phaseIds = [
    ...run.briefs.map((brief) => brief.phaseId),
    ...run.steps.map((step) =>
      step.sourceRef?.startsWith(`${runId}:`)
        ? step.sourceRef.slice(runId.length + 1)
        : step.sourceRef
    ),
  ].filter((id): id is string => Boolean(id))
  const phaseNumbers = run.steps.flatMap((step) => {
    const match = PHASE_STEP_KEY.exec(step.key)
    return match ? [Number(match[1])] : []
  })
  const phaseFilters = [
    ...(phaseIds.length ? [{ id: { in: phaseIds } }] : []),
    ...(run.planId && phaseNumbers.length
      ? [{ planId: run.planId, number: { in: phaseNumbers } }]
      : []),
  ]
  const phaseIssues = phaseFilters.length
    ? await prisma.planPhaseIssue.findMany({
        where: { tenantId, phase: { OR: phaseFilters } },
        select: { issueId: true },
      })
    : []
  const namedIds = [
    ...new Set([
      ...phaseIssues.map((link) => link.issueId),
      ...run.executions.flatMap((execution) =>
        (execution.briefId || execution.stepId) && execution.assignedIssueId
          ? [execution.assignedIssueId]
          : []
      ),
    ]),
  ].filter((id) => id !== run.issue.id)
  const openNamed = namedIds.length
    ? await prisma.issue.findMany({
        where: {
          tenantId,
          id: { in: namedIds },
          deletedAt: null,
          completedAt: null,
          canceledAt: null,
        },
        select: { identifier: true },
        orderBy: { identifier: 'asc' },
      })
    : []

  const openBriefIds = run.briefs
    .filter((brief) => OPEN_COMPLETION_BRIEF_STATUSES.includes(brief.status))
    .map((brief) => brief.id)
  const mergedPr =
    openBriefIds.length && run.issue.completedAt !== null && !openNamed.length
      ? await prisma.workItemDevelopmentLink.findFirst({
          where: {
            tenantId,
            runId,
            kind: 'pull-request',
            state: 'merged',
            tier: 'closing',
            workItemId: { in: [run.issue.id, ...namedIds] },
          },
          select: { url: true },
        })
      : null

  return {
    status: run.status as RunStatus,
    projectId: run.projectId,
    ownIssue: {
      id: run.issue.id,
      key: run.issue.identifier,
      done: run.issue.completedAt !== null,
      canceled: run.issue.canceledAt !== null,
    },
    openNamedIssues: openNamed.map((issue) => issue.identifier),
    runningSessionIds: run.executions
      .filter((execution) => RUNNING.includes(execution.status))
      .map((execution) => execution.id),
    openBriefIds,
    mergedPrUrl: mergedPr?.url,
    executionCount: run.executions.length,
  }
}

/** Open Runs on these Issues, or whose steps or Briefs name one of them. */
export async function listOpenRunIdsNamingIssues(
  tenantId: string,
  issueIds: string[]
): Promise<string[]> {
  const phases = await prisma.planPhase.findMany({
    where: { tenantId, issues: { some: { issueId: { in: issueIds } } } },
    select: { id: true, planId: true, number: true },
  })
  const phaseIds = phases.map((phase) => phase.id)
  const rows = await prisma.run.findMany({
    where: {
      tenantId,
      ...openRun,
      OR: [
        { issueId: { in: issueIds } },
        {
          executions: {
            some: {
              assignedIssueId: { in: issueIds },
              OR: [{ briefId: { not: null } }, { stepId: { not: null } }],
            },
          },
        },
        ...(phaseIds.length
          ? [
              { briefs: { some: { phaseId: { in: phaseIds } } } },
              { steps: { some: { sourceRef: { in: phaseIds } } } },
              ...phaseIds.map((id) => ({
                steps: { some: { sourceRef: { endsWith: `:${id}` } } },
              })),
              ...phases.map((phase) => ({
                planId: phase.planId,
                steps: { some: { key: `phase-${phase.number}` } },
              })),
            ]
          : []),
      ],
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  return rows.map((row) => row.id)
}

/** Open Runs of these sessions that have none left running and a closed Issue. */
export function listIdleRunsOfSessions(
  tenantId: string,
  executionIds: string[]
) {
  return prisma.run.findMany({
    where: {
      tenantId,
      ...openRun,
      executions: {
        some: { id: { in: executionIds } },
        none: { status: { in: RUNNING } },
      },
      issue: {
        OR: [{ completedAt: { not: null } }, { canceledAt: { not: null } }],
      },
    },
    select: { id: true, tenant: { select: { organizationId: true } } },
  })
}

export function listOpenRunPage(
  tenantId: string,
  take: number,
  after?: string
) {
  return prisma.run.findMany({
    where: { tenantId, ...openRun, ...(after ? { id: { gt: after } } : {}) },
    select: {
      id: true,
      issueId: true,
      issue: { select: { identifier: true } },
    },
    orderBy: { id: 'asc' },
    take,
  })
}
