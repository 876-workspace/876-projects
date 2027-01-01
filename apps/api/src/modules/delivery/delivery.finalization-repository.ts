import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { endClosedRunExecutions } from './delivery.execution-sweep.js'
import {
  isSemanticTaskClass,
  tenantIdFromRow,
  type TenantId,
} from '@876/projects/contracts'
import { runFinalizationSnapshotV1Schema } from '@876/projects/contracts'
import type {
  CompleteRunInput,
  RunFinalizationSnapshot,
} from '@876/projects/contracts'
import { generateId } from '../../platform/ids.js'
import { canonicalTaskAttempts } from '../run-tasks/index.js'
import {
  createIssueTransaction,
  type IssueTransaction,
} from '../issues/index.js'
import { docsDebtForRun } from '../docs/index.js'
import { appendOutboxEvent } from '../automation/index.js'
import { recordEntityEvent } from '../projects/project-activity.js'
import { deliveryEventData } from './delivery.event-repository.js'
import {
  expirePendingAccessRequests,
  withRunTransaction,
} from './delivery.repository.js'
import type { RunCompletionState } from './delivery.completion.js'
import { EXTERNAL_EVIDENCE_PROVENANCE } from '@876/projects/runtime/trust'
import { formatEndReason } from '@876/projects/agent-end-reason'
import { skipOpenTodos } from './delivery.open-todos.js'
import { serializeRun, type RunRow } from './delivery.serializers.js'
import {
  EXECUTION_STATUS_EVENTS,
  isTerminalExecutionStatus,
  runtimeRecoveryClock,
} from './delivery.lifecycle.js'

/** Why closing a delivery ended a session that was still open. */
const closingReason = (status: string, result: string) =>
  formatEndReason(
    status === 'completed' || status === 'canceled' ? status : 'auto-ended',
    `The delivery closed with the result ${result}.`
  )

async function lockedIssue(
  tx: Prisma.TransactionClient,
  tenantId: TenantId,
  issueId: string
) {
  const issue = await tx.issue.findFirst({ where: { tenantId, id: issueId } })
  if (!issue) throw new Error('Delivery invariant: locked Issue is missing')
  return issue
}

type CompletionRunRow = Pick<
  RunRow,
  | 'id'
  | 'projectId'
  | 'issueId'
  | 'status'
  | 'strategy'
  | 'trackingPolicySnapshot'
  | 'planId'
  | 'planRevisionId'
  | 'docsStatus'
  | 'documentationEvidence'
  | 'workingBranch'
  | 'reconciledAt'
>

async function loadRunCompletionState(
  tx: Prisma.TransactionClient,
  tenantId: string,
  run: CompletionRunRow
): Promise<RunCompletionState> {
  const runId = run.id
  const [checks, criteria, executions, steps, taskAttempts, policy, briefs] =
    await Promise.all([
      tx.verification.findMany({
        where: {
          tenantId,
          runId,
          OR: [
            { evidenceProvenance: null },
            {
              evidenceProvenance: { not: EXTERNAL_EVIDENCE_PROVENANCE },
            },
          ],
        },
        select: { id: true, status: true },
      }),
      tx.issueAcceptanceCriterion.findMany({
        where: { tenantId, issueId: run.issueId },
        select: { id: true, status: true },
      }),
      tx.execution.findMany({
        where: { tenantId, runId },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          status: true,
          role: true,
          parentExecutionId: true,
        },
      }),
      tx.runStep.findMany({
        where: { tenantId, runId },
        select: { id: true, status: true },
      }),
      tx.runTaskAttempt.findMany({
        where: { tenantId, runId },
        orderBy: [{ taskId: 'asc' }, { attemptNumber: 'desc' }],
        distinct: ['taskId'],
        select: {
          taskId: true,
          status: true,
          updatedAt: true,
          task: { select: { taskClass: true } },
        },
      }),
      tx.projectDevelopmentPolicy.findFirst({
        where: { tenantId, projectId: run.projectId },
      }),
      tx.brief.findMany({
        where: { tenantId, runId },
        select: { id: true, status: true },
      }),
    ])
  // Open Docs requirements for the Run's changes; feeds the Tier 1 gate.
  const docsDebt = await docsDebtForRun(tenantId, run.projectId, runId)
  return {
    run: {
      ...run,
      docsDebt,
    },
    checks,
    criteria,
    executions,
    steps,
    policy,
    briefs,
    reports: [],
    taskAttempts: canonicalTaskAttempts(
      taskAttempts.filter((task) => isSemanticTaskClass(task.task.taskClass))
    ),
  }
}

/** Read the same decisions as finalization, without locking or updating the Run. */
export async function readRunCompletionState(
  tenantId: string,
  projectId: string,
  runId: string
) {
  const run = await prisma.run.findFirst({
    where: { tenantId, projectId, id: runId },
  })
  return run ? loadRunCompletionState(prisma, tenantId, run) : null
}

export function withRunCompletionWrite<T>(
  tenantId: string,
  runId: string,
  operation: (store: {
    run: RunRow
    issue: { id: string; status: string }
    hasIssueResolution(): Promise<boolean>
    issueTransaction: IssueTransaction
    hasCompetingRun(): Promise<boolean>
    hasLiveRuntime(timestamp: number): Promise<boolean>
    recoveryEvidence(
      timestamp: number
    ): Promise<{ latestEvidenceAt: number; startupPending: boolean }>
    interruptionEligible(
      timestamp: number,
      ttlSeconds: number
    ): Promise<boolean>
    recordIssueRetry(
      id: string,
      timestamp: bigint,
      actorUserId: string,
      status: string
    ): Promise<void>
    recordResume(
      id: string,
      timestamp: bigint,
      actorUserId: string
    ): Promise<void>
    state(scope?: 'lifecycle' | 'tracking'): Promise<RunCompletionState>
    complete(
      timestamp: bigint,
      patch?: Partial<CompleteRunInput> & {
        preserveRoot?: boolean
        requestedFinalizerId?: string | null
        closedByExecutionId?: string | null
        humanUserId?: string | null
        unresolvedWorkSnapshot?: Prisma.InputJsonValue
        verificationSnapshot?: RunFinalizationSnapshot['verification']
        finalization?: RunRow['finalization']
        /** Statuses the Run passes through before it is completed. */
        steps?: readonly string[]
      }
    ): Promise<RunRow>
  }) => Promise<T>,
  transaction?: Prisma.TransactionClient,
  skipLocked = false
) {
  return withRunTransaction(
    tenantId,
    runId,
    async (tx, run) => {
      const issue = await lockedIssue(
        tx,
        tenantIdFromRow(tenantId),
        run.issueId
      )
      return operation({
        run,
        issue,
        hasIssueResolution: async () =>
          (await tx.deliveryEvent.count({
            where: {
              tenantId,
              runId,
              eventType: 'delivery.issue-lifecycle-retried',
            },
          })) > 0,
        recordResume: async (id, timestamp, actorUserId) => {
          const event = deliveryEventData(
            tenantId,
            run.projectId,
            run.issueId,
            runId,
            id,
            {
              subjectType: 'run',
              subjectId: runId,
              eventType: 'delivery.resume-requested',
              actorType: 'user',
              actorUserId,
              occurredAt: timestamp,
            }
          )
          await tx.deliveryEvent.create({
            data: { ...event, metadata: Prisma.DbNull },
          })
        },
        recordIssueRetry: async (id, timestamp, actorUserId, status) => {
          const event = deliveryEventData(
            tenantId,
            run.projectId,
            run.issueId,
            runId,
            id,
            {
              subjectType: 'run',
              subjectId: runId,
              eventType: 'delivery.issue-lifecycle-retried',
              actorType: 'user',
              actorUserId,
              occurredAt: timestamp,
              metadata: { finalIssueState: status },
            }
          )
          await tx.deliveryEvent.create({
            data: { ...event, metadata: event.metadata ?? Prisma.DbNull },
          })
          await appendOutboxEvent(tx, {
            tenantId,
            type: 'delivery.finalized',
            subjectType: 'work-item',
            subjectId: run.issueId,
            payload: {
              runId,
              issueId: run.issueId,
              issueLifecycleRetried: true,
              finalIssueState: status,
            },
          })
        },
        issueTransaction: createIssueTransaction(tx),
        hasCompetingRun: async () =>
          (await tx.run.count({
            where: {
              tenantId,
              issueId: run.issueId,
              id: { not: runId },
              status: { notIn: ['completed', 'failed', 'canceled'] },
            },
          })) > 0,
        hasLiveRuntime: async (timestamp) => {
          const executions = await tx.execution.findMany({
            where: { tenantId, runId, status: 'running' },
            include: { harnessSession: true },
          })
          return executions.some(
            (execution) =>
              execution.lastServerActivityAt !== null &&
              Number(execution.lastServerActivityAt) <= timestamp &&
              Number(execution.lastServerActivityAt) >= timestamp - 120
          )
        },
        recoveryEvidence: async (timestamp) => {
          const executions = await tx.execution.findMany({
            where: { tenantId, runId },
            include: { harnessSession: true },
          })
          return runtimeRecoveryClock(run.createdAt, executions, timestamp)
        },
        interruptionEligible: async (timestamp, ttlSeconds) => {
          const executions = await tx.execution.findMany({
            where: { tenantId, runId },
            include: { harnessSession: true },
          })
          const clock = runtimeRecoveryClock(
            run.createdAt,
            executions,
            timestamp
          )
          return (
            !clock.startupPending &&
            timestamp - clock.latestEvidenceAt >= ttlSeconds &&
            (run.waitExpectedUntil == null ||
              Number(run.waitExpectedUntil) <= timestamp)
          )
        },
        state: () => loadRunCompletionState(tx, tenantId, run),
        complete: async (
          timestamp,
          patch?: Partial<CompleteRunInput> & {
            preserveRoot?: boolean
            requestedFinalizerId?: string | null
            closedByExecutionId?: string | null
            humanUserId?: string | null
            unresolvedWorkSnapshot?: Prisma.InputJsonValue
            verificationSnapshot?: RunFinalizationSnapshot['verification']
            finalization?: RunRow['finalization']
            steps?: readonly string[]
          }
        ) => {
          const actorExecutionId =
            patch?.requestedFinalizerId ?? patch?.closedByExecutionId ?? null
          if (patch?.cancelChildren) {
            const canceledChildren = await tx.execution.updateManyAndReturn({
              where: {
                tenantId,
                runId,
                parentExecutionId: { not: null },
                status: { in: ['queued', 'running'] },
              },
              data: {
                status: 'canceled',
                finishedAt: timestamp,
                updatedAt: timestamp,
                terminationReason: formatEndReason(
                  'canceled',
                  'Child cancellation explicitly requested at Run finalization.'
                ),
              },
              select: { id: true },
            })
            await skipOpenTodos(
              tx,
              tenantId,
              canceledChildren.map((child) => child.id),
              timestamp
            )
            await expirePendingAccessRequests(
              tx,
              tenantId,
              canceledChildren.map((child) => child.id),
              timestamp
            )
          }
          for (const waiver of patch?.waivers ?? []) {
            if (waiver.kind === 'verification')
              await tx.verification.update({
                where: { tenantId, id: waiver.id, runId },
                data: {
                  status: 'waived',
                  summary: waiver.reason,
                  verifiedAt: timestamp,
                  updatedAt: timestamp,
                },
              })
            else
              await tx.issueAcceptanceCriterion.update({
                where: { tenantId, id: waiver.id, issueId: run.issueId },
                data: {
                  status: 'waived',
                  verifiedAt: timestamp,
                  verifiedByUserId: patch?.humanUserId,
                  verifiedByExecutionId: patch?.finalizingExecutionId,
                  updatedAt: timestamp,
                },
              })
          }
          if (patch?.result === 'interrupted') {
            const interruptedExecutions =
              await tx.execution.updateManyAndReturn({
                where: {
                  tenantId,
                  runId,
                  status: { in: ['queued', 'running'] },
                },
                data: {
                  status: 'interrupted',
                  terminationReason: formatEndReason(
                    'auto-ended',
                    'Delivery ended without a trustworthy recorded outcome.'
                  ),
                  finishedAt: timestamp,
                  updatedAt: timestamp,
                },
                select: { id: true },
              })
            await skipOpenTodos(
              tx,
              tenantId,
              interruptedExecutions.map((execution) => execution.id),
              timestamp
            )
            await expirePendingAccessRequests(
              tx,
              tenantId,
              interruptedExecutions.map((execution) => execution.id),
              timestamp
            )
          }
          const resolutions = patch?.taskResolutions ?? []
          if (resolutions.length) {
            const attempts = await tx.runTaskAttempt.findMany({
              where: {
                tenantId,
                runId,
                taskId: { in: resolutions.map((item) => item.taskId) },
              },
              orderBy: [{ taskId: 'asc' }, { attemptNumber: 'desc' }],
              distinct: ['taskId'],
              select: { id: true, taskId: true },
            })
            const attemptsByTask = new Map(
              attempts.map((attempt) => [attempt.taskId, attempt.id])
            )
            const groups = new Map<string, typeof resolutions>()
            for (const resolution of resolutions) {
              if (!attemptsByTask.has(resolution.taskId))
                throw new Error(
                  'Finalization Task identity changed under the Run lock.'
                )
              const key = JSON.stringify([
                resolution.status,
                resolution.reason ?? null,
              ])
              groups.set(key, [...(groups.get(key) ?? []), resolution])
            }
            for (const group of groups.values()) {
              const resolution = group[0]!
              await tx.runTaskAttempt.updateMany({
                where: {
                  tenantId,
                  runId,
                  id: {
                    in: group.map((item) => attemptsByTask.get(item.taskId)!),
                  },
                },
                data: {
                  status: resolution.status,
                  completedAt: timestamp,
                  updatedAt: timestamp,
                  failureReason: resolution.reason ?? null,
                },
              })
              await tx.runTask.updateMany({
                where: {
                  tenantId,
                  id: { in: group.map((item) => item.taskId) },
                },
                data: {
                  status: resolution.status,
                  updatedAt: timestamp,
                  revision: { increment: 1 },
                  completedAt:
                    resolution.status === 'completed' ? timestamp : null,
                  canceledAt:
                    resolution.status === 'canceled' ? timestamp : null,
                  blockingReason: resolution.reason ?? null,
                },
              })
            }
          }
          await tx.runStep.updateMany({
            where: {
              tenantId,
              runId,
              status: { in: ['planned', 'ready', 'running'] },
            },
            data: {
              status: patch?.result === 'completed' ? 'completed' : 'canceled',
              finishedAt: timestamp,
              updatedAt: timestamp,
            },
          })
          // A reopened Run is finalized again, so its record names must differ.
          const earlier =
            typeof tx.deliveryEvent.count === 'function'
              ? await tx.deliveryEvent.count({
                  where: { tenantId, runId, eventType: 'delivery.finalized' },
                })
              : 0
          const again = earlier ? `_${earlier + 1}` : ''
          const root = patch?.finalizingExecutionId
            ? await tx.execution.findFirstOrThrow({
                where: { tenantId, runId, id: patch.finalizingExecutionId },
              })
            : await tx.execution.findFirst({
                where: { tenantId, runId, parentExecutionId: null },
                orderBy: { createdAt: 'desc' },
              })
          let rootEvent:
            | (typeof EXECUTION_STATUS_EVENTS)[keyof typeof EXECUTION_STATUS_EVENTS]
            | undefined
          if (root && !patch?.preserveRoot) {
            const status = isTerminalExecutionStatus(root.status)
              ? root.status
              : ['failed', 'canceled', 'interrupted'].includes(
                    patch?.result ?? ''
                  )
                ? patch!.result!
                : 'completed'
            rootEvent =
              EXECUTION_STATUS_EVENTS[
                status as keyof typeof EXECUTION_STATUS_EVENTS
              ]
            if (!rootEvent)
              throw new Error(
                `Delivery invariant: no event for execution status ${status}`
              )
            if (patch?.finalization)
              patch.finalization.execution = { id: root.id, status }
            if (!isTerminalExecutionStatus(root.status)) {
              await tx.execution.update({
                where: { tenantId, id: root.id },
                data: {
                  status,
                  finishedAt: timestamp,
                  updatedAt: timestamp,
                  reportSummary: patch?.completionSummary,
                  terminationReason: closingReason(
                    status,
                    patch?.result ?? 'completed'
                  ),
                },
              })
              await skipOpenTodos(tx, tenantId, [root.id], timestamp)
              await expirePendingAccessRequests(
                tx,
                tenantId,
                [root.id],
                timestamp
              )
            }
            const report = await tx.executionReport.aggregate({
              where: { tenantId, executionId: root.id },
              _max: { sequence: true },
            })
            await tx.executionReport.create({
              data: {
                id: `exreport_finalize_${runId}${again}`,
                tenantId,
                executionId: root.id,
                sequence: (report._max.sequence ?? 0) + 1,
                kind:
                  root.role === 'orchestrator'
                    ? 'orchestration'
                    : 'implementation',
                status: 'final',
                result: ['completed', 'partial', 'failed'].includes(
                  patch?.result ?? ''
                )
                  ? patch!.result!
                  : null,
                title: 'Delivery finalization',
                summary: patch?.completionSummary ?? '',
                bodyMarkdown: patch?.completionSummary ?? '',
                sourceRef: `delivery-finalization:${runId}${again}`,
                submittedAt: timestamp,
                finalizedAt: timestamp,
                createdAt: timestamp,
                updatedAt: timestamp,
              },
            })
          }
          const completed = await tx.run.update({
            where: { id: runId, tenantId },
            data: {
              status: 'completed',
              result: patch?.result ?? run.result ?? null,
              completionSummary:
                patch?.completionSummary ?? run.completionSummary ?? null,
              completedAt: timestamp,
              updatedAt: timestamp,
              waitReason: null,
              waitExpectedUntil: null,
            },
          })
          const actor = patch?.humanUserId
            ? { type: 'user' as const, id: patch.humanUserId }
            : patch?.closedByExecutionId
              ? { type: 'agent' as const, id: patch.closedByExecutionId }
              : { type: 'system' as const, id: null }
          // The statuses passed through are recorded as if each was a call.
          let from = run.status
          for (const to of patch?.steps ?? []) {
            await recordEntityEvent(tx, {
              tenantId,
              entityType: 'run',
              entityId: runId,
              actor,
              createdAt: timestamp,
              type: 'status_changed',
              from,
              to,
            })
            const step = deliveryEventData(
              tenantId,
              run.projectId,
              run.issueId,
              runId,
              generateId('deliveryEvent'),
              {
                subjectType: 'run',
                subjectId: runId,
                eventType: 'run.status-changed',
                actorType: patch?.humanUserId
                  ? 'user'
                  : actorExecutionId
                    ? 'execution'
                    : 'system',
                actorUserId: patch?.humanUserId ?? null,
                actorExecutionId,
                occurredAt: timestamp,
                metadata: { fromStatus: from, toStatus: to },
              }
            )
            await tx.deliveryEvent.create({
              data: { ...step, metadata: step.metadata ?? Prisma.DbNull },
            })
            from = to
          }
          await recordEntityEvent(tx, {
            tenantId,
            entityType: 'run',
            entityId: runId,
            actor,
            createdAt: timestamp,
            type: 'status_changed',
            from,
            to: 'completed',
            metadata: { result: patch?.result ?? run.result ?? null },
          })
          const event = deliveryEventData(
            tenantId,
            run.projectId,
            run.issueId,
            runId,
            `devt_finalization_${runId}${again}`,
            {
              subjectType: 'run',
              subjectId: runId,
              eventType: 'delivery.finalized',
              actorType: patch?.humanUserId
                ? 'user'
                : actorExecutionId
                  ? 'execution'
                  : 'system',
              actorUserId: patch?.humanUserId ?? null,
              actorExecutionId,
              occurredAt: timestamp,
              metadata: JSON.parse(
                JSON.stringify(
                  runFinalizationSnapshotV1Schema.parse({
                    snapshotVersion: 1,
                    finalizingExecutionId: patch?.requestedFinalizerId ?? null,
                    humanUserId: patch?.humanUserId ?? null,
                    result: completed.result,
                    finalizerType: patch?.humanUserId
                      ? 'human'
                      : actorExecutionId
                        ? 'execution'
                        : 'system',
                    finalizedBy:
                      patch?.humanUserId ??
                      actorExecutionId ??
                      'system:reconciler',
                    run: serializeRun({
                      ...completed,
                      finalization: patch?.finalization,
                    }),
                    unresolvedWorkSnapshot:
                      patch?.unresolvedWorkSnapshot ?? null,
                    taskResolutions: patch?.taskResolutions ?? [],
                    verification: patch?.verificationSnapshot,
                    waivers: (patch?.waivers ?? []).map((waiver) => ({
                      ...waiver,
                      actorUserId: patch!.humanUserId,
                      timestamp: Number(timestamp),
                      runId,
                      issueId: run.issueId,
                    })),
                    cancelChildren: patch?.cancelChildren ?? false,
                  })
                )
              ),
            }
          )
          await tx.deliveryEvent.create({
            data: { ...event, metadata: event.metadata ?? Prisma.DbNull },
          })
          // Closing a Run ends what it left open; a closed Run accepts no
          // status writes, so nothing else could.
          await endClosedRunExecutions(tx, tenantId, timestamp, runId)
          for (const [eventType, subjectType, subjectId] of [
            ['run.completed', 'run', runId],
            ...(root && rootEvent
              ? [[rootEvent, 'execution', root.id] as const]
              : []),
          ] as const) {
            await tx.deliveryEvent.create({
              data: {
                id: `devt_finalize_${subjectId}${again}`,
                tenantId,
                projectId: run.projectId,
                issueId: run.issueId,
                runId,
                eventType,
                subjectType,
                subjectId,
                actorType: patch?.humanUserId
                  ? 'user'
                  : actorExecutionId
                    ? 'execution'
                    : 'system',
                actorUserId: patch?.humanUserId ?? null,
                actorExecutionId,
                occurredAt: timestamp,
                createdAt: timestamp,
                metadata: { result: completed.result },
              },
            })
            await appendOutboxEvent(tx, {
              tenantId,
              type: eventType,
              subjectType: 'work-item',
              subjectId: run.issueId,
              payload: {
                runId,
                executionId: root?.id ?? null,
                issueId: run.issueId,
                result: completed.result,
              },
            })
          }
          await appendOutboxEvent(tx, {
            tenantId,
            type: 'delivery.finalized',
            subjectType: 'work-item',
            subjectId: run.issueId,
            payload: {
              runId,
              executionId: root?.id ?? null,
              issueId: run.issueId,
              result: completed.result,
              finalization: patch?.finalization ?? null,
            },
          })
          return { ...completed, finalization: patch?.finalization }
        },
      })
    },
    transaction,
    skipLocked
  )
}
