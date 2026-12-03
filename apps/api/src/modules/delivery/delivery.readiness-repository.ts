import { isSemanticTaskClass } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { resolveFinalizationReadiness } from './delivery.completion.js'
import {
  BRIEF_RUN_COMPLETION_STATUSES,
  PHASE_RUN_COMPLETION_STATUSES,
} from './delivery.lifecycle.js'
import { canonicalTaskAttempts } from '../run-tasks/index.js'

// Read-only projection. Finalization recomputes these requirements under lifecycle locks.
export async function listRunReadiness(tenantId: string, runIds: string[]) {
  if (!runIds.length)
    return new Map<string, ReturnType<typeof resolveFinalizationReadiness>>()
  const [runs] = await Promise.all([
    prisma.run.findMany({
      where: { tenantId, id: { in: runIds } },
      select: {
        id: true,
        status: true,
        strategy: true,
        trackingPolicySnapshot: true,
        executions: {
          select: {
            id: true,
            status: true,
            role: true,
            parentExecutionId: true,
          },
        },
        verifications: {
          select: { id: true, status: true, evidenceProvenance: true },
        },
        steps: { select: { id: true, status: true } },
        briefs: {
          where: { status: { notIn: [...BRIEF_RUN_COMPLETION_STATUSES] } },
          select: { id: true },
        },
        plan: {
          select: {
            phases: {
              select: {
                id: true,
                status: true,
                briefs: {
                  where: {
                    runId: null,
                    status: { notIn: [...BRIEF_RUN_COMPLETION_STATUSES] },
                  },
                  select: { id: true },
                },
              },
            },
          },
        },
        taskAttempts: {
          select: {
            taskId: true,
            status: true,
            updatedAt: true,
            task: { select: { taskClass: true } },
          },
          orderBy: { attemptNumber: 'desc' },
        },
        issue: {
          select: {
            acceptanceCriteria: { select: { id: true, status: true } },
          },
        },
        project: { select: { developmentTrackingPolicy: true } },
      },
    }),
  ])
  return new Map(
    runs.map((run) => {
      const latest = new Map<string, (typeof run.taskAttempts)[number]>()
      for (const attempt of run.taskAttempts)
        if (!latest.has(attempt.taskId)) latest.set(attempt.taskId, attempt)
      const phases = run.plan?.phases ?? []
      return [
        run.id,
        resolveFinalizationReadiness({
          run: {
            ...run,
          },
          executions: run.executions,
          checks: run.verifications,
          criteria: run.issue.acceptanceCriteria,
          steps: run.steps,
          openPlanWork: {
            briefs: [...run.briefs, ...phases.flatMap((phase) => phase.briefs)],
            phases: phases.filter(
              (phase) => !PHASE_RUN_COMPLETION_STATUSES.some(
                (status) => status === phase.status
              )
            ),
          },
          taskAttempts: canonicalTaskAttempts(
            [...latest.values()].filter((attempt) =>
              isSemanticTaskClass(attempt.task.taskClass)
            )
          ),
          reports: [],
          policy: run.project.developmentTrackingPolicy,
        }),
      ]
    })
  )
}
