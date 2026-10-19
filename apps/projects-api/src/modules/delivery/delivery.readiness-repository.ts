import { prisma } from '../../db/index.js'
import { listUnaddressedTier1ForRuns } from '../docs/index.js'
import { resolveFinalizationReadiness } from './delivery.completion.js'
import { canonicalTaskAttempts } from '../run-tasks/index.js'

// Read-only projection. Finalization recomputes these requirements under lifecycle locks.
export async function listRunReadiness(tenantId: string, runIds: string[]) {
  if (!runIds.length)
    return new Map<string, ReturnType<typeof resolveFinalizationReadiness>>()
  const [runs, obligations] = await Promise.all([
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
        verifications: { select: { id: true, status: true } },
        steps: { select: { id: true, status: true } },
        taskAttempts: {
          select: {
            taskId: true,
            status: true,
            updatedAt: true,
            task: {
              select: {
                taskClass: true,
                syncLinks: {
                  select: {
                    harnessKey: true,
                    externalListId: true,
                    externalTaskId: true,
                  },
                },
              },
            },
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
    listUnaddressedTier1ForRuns(tenantId, runIds),
  ])
  return new Map(
    runs.map((run) => {
      const latest = new Map<string, (typeof run.taskAttempts)[number]>()
      for (const attempt of run.taskAttempts)
        if (!latest.has(attempt.taskId)) latest.set(attempt.taskId, attempt)
      return [
        run.id,
        resolveFinalizationReadiness({
          run: {
            ...run,
            docsDebt: {
              blocked: 0,
              oldestBlockedAt: null,
              tier1Unresolved: obligations
                .filter((obligation) => obligation.runId === run.id)
                .map((obligation) => obligation.id),
            },
          },
          executions: run.executions,
          checks: run.verifications,
          criteria: run.issue.acceptanceCriteria,
          steps: run.steps,
          taskAttempts: canonicalTaskAttempts(
            [...latest.values()]
              .filter((attempt) => attempt.task.taskClass !== 'system')
              .map((attempt) => ({
                ...attempt,
                syncLinks: attempt.task.syncLinks,
              }))
          ),
          reports: [],
          policy: run.project.developmentTrackingPolicy,
        }),
      ]
    })
  )
}
