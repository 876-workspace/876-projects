import {
  decodeRunFinalizationSnapshot,
  runStatusSchema,
  type DocsCheckpointResult,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import { finalizeRunDocs, recordDocsCheckpoint } from '../docs/index.js'
import * as repository from './delivery.repository.js'
import { requireExecutionAdmission } from './delivery.admission.service.js'
import {
  resolveFinalizationReadiness,
  resolveResultCompletionBlockers,
  resolveEffectiveRunTrackingPolicy,
  verificationOutcome,
} from './delivery.completion.js'
import {
  canTransitionRun,
  isTerminalRunStatus,
  runLifecycleCapabilities,
} from './delivery.lifecycle.js'
import {
  resolveEnabledTenant,
  resolveRun,
  assertRunMutable,
  type ServiceResult,
} from './delivery.service.js'
import type { CompleteRunBody } from './delivery.schemas.js'
import type { RunRow, SerializedRun } from './delivery.serializers.js'
import { serializeRun } from './delivery.serializers.js'
import { getLogger } from '../../platform/logger.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

const now = () => toDbUnixSeconds(nowUnixSeconds())
const log = getLogger('delivery-finalization')

export async function completeRun(
  organizationId: string,
  runId: string,
  body: CompleteRunBody = {},
  humanUserId: string | null = null,
  systemInterruption = false,
  transaction?: Prisma.TransactionClient
): Promise<ServiceResult<SerializedRun>> {
  if (body.result === 'interrupted' && !humanUserId && !systemInterruption)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Interrupted outcomes require an authorized operator or system recovery action.',
      }),
    }
  if (body.waivers?.length && !humanUserId)
    return {
      data: null,
      error: getError('projects/waiver-authorization-required'),
    }
  const resolved = await resolveEnabledTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const run = await resolveRun(resolved.data.id, runId)
  if (run.error !== null) return run
  // Run completion is the terminal delivery claim: the attributed
  // finalizing execution must be admitted before the run goes terminal.
  if (body.finalizingExecutionId && !isTerminalRunStatus(run.data.status)) {
    const finalizer = await repository.retrieveExecution(
      resolved.data.id,
      body.finalizingExecutionId
    )
    if (
      !finalizer ||
      finalizer.runId !== run.data.id ||
      finalizer.parentExecutionId !== null ||
      !['implementer', 'orchestrator'].includes(finalizer.role)
    )
      return { data: null, error: getError('projects/execution-not-found') }
    const completionDenial = await requireExecutionAdmission(
      resolved.data.id,
      body.finalizingExecutionId
    )
    if (completionDenial) return { data: null, error: completionDenial }
  } else if (!body.finalizingExecutionId && !humanUserId && !systemInterruption)
    return {
      data: null,
      error: getError('projects/admission-required', {
        description:
          'AI completion requires finalizingExecutionId; human completion requires an authenticated user session.',
      }),
    }
  const result = await repository.withRunCompletionWrite(
    resolved.data.id,
    run.data.id,
    async (store) => {
      if (isTerminalRunStatus(store.run.status)) {
        const stored = await repository.retrieveRunFinalization(
          resolved.data.id,
          run.data.id
        )
        const metadata = stored?.metadata
        if (
          metadata &&
          typeof metadata === 'object' &&
          !Array.isArray(metadata) &&
          metadata.finalizingExecutionId ===
            (body.finalizingExecutionId ?? null) &&
          metadata.humanUserId === humanUserId &&
          metadata.result === body.result
        ) {
          const snapshot = decodeRunFinalizationSnapshot(metadata).run
          return {
            data: {
              ...snapshot,
              ...(snapshot.finalization
                ? {
                    finalization: {
                      ...snapshot.finalization,
                      idempotentReplay: true,
                    },
                  }
                : {}),
              lifecycleCapabilities: runLifecycleCapabilities(snapshot.status),
              documentationEvidence: snapshot.documentationEvidence ?? [],
              reconciledAt: snapshot.reconciledAt ?? null,
              reconciledByExecutionId: snapshot.reconciledByExecutionId ?? null,
              reconciliationSourceRef: snapshot.reconciliationSourceRef ?? null,
            },
            error: null,
          }
        }
        return { data: null, error: getError('projects/run-immutable') }
      }
      const immutable = assertRunMutable(store.run)
      if (immutable) return { data: null, error: immutable }
      if (!body.result || !body.completionSummary?.trim())
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description:
              'Finalization requires a truthful result and completionSummary.',
          }),
        }
      if (humanUserId && (await store.hasLiveRuntime(nowUnixSeconds())))
        return {
          data: null,
          error: getError('projects/completion-blocked', {
            description:
              'A fresh runtime is observed. Let the active root finalize or explicitly stop the runtime before operator finalization.',
          }),
        }
      if (body.result === 'interrupted') {
        if (
          !(await store.interruptionEligible(
            nowUnixSeconds(),
            systemInterruption && !body.supersededByRunId ? 86400 : 90
          ))
        )
          return {
            data: null,
            error: getError('projects/completion-blocked', {
              description:
                'A recent runtime or takeover prevents interruption.',
            }),
          }
      } else if (systemInterruption)
        return { data: null, error: getError('projects/invalid-request') }
      if (
        (body.result ?? 'completed') === 'completed' &&
        !canTransitionRun(runStatusSchema.parse(store.run.status), 'completed')
      )
        return {
          data: null,
          error: getError('projects/invalid-run-transition'),
        }
      const completionState = await store.state('tracking')
      if (body.cancelChildren && body.result === 'completed')
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description:
              'Successful finalization cannot cancel unresolved child work.',
          }),
        }
      if (body.cancelChildren)
        for (const execution of completionState.executions)
          if (
            execution.parentExecutionId !== null &&
            ['queued', 'running'].includes(execution.status)
          )
            execution.status = 'canceled'
      if (
        systemInterruption &&
        !body.supersededByRunId &&
        resolveFinalizationReadiness(completionState) === 'ready'
      )
        return {
          data: null,
          error: getError('projects/completion-blocked', {
            description:
              'Durable completion evidence is ready for operator finalization; do not interrupt this attempt.',
          }),
        }
      const finalizerId =
        body.finalizingExecutionId ??
        (humanUserId || systemInterruption
          ? completionState.executions.find(
              (execution) =>
                execution.parentExecutionId === null &&
                execution.status === 'running'
            )?.id
          : undefined)
      const tasks = new Map(
        (completionState.taskAttempts ?? []).flatMap((task) =>
          (task.aliases ?? [task.id]).map((id) => [id, task] as const)
        )
      )
      const taskResolutions = new Map<
        string,
        NonNullable<CompleteRunBody['taskResolutions']>[number]
      >()
      for (const task of completionState.taskAttempts ?? []) {
        if (
          (task.aliases?.length ?? 0) < 2 ||
          !['completed', 'canceled'].includes(task.status)
        )
          continue
        for (const alias of task.aliases ?? [])
          taskResolutions.set(alias, {
            taskId: alias,
            status: task.status as 'completed' | 'canceled',
            ...(task.status === 'canceled'
              ? {
                  reason:
                    'Reconciled duplicate representation of the canceled canonical native Task.',
                }
              : {}),
          })
      }
      for (const waiver of body.waivers ?? []) {
        const item = (
          waiver.kind === 'verification'
            ? completionState.checks
            : completionState.criteria
        ).find((entry) => entry.id === waiver.id)
        if (!item || !humanUserId)
          return {
            data: null,
            error: getError('projects/invalid-request', {
              description:
                'The waiver is unknown or forbidden by completion policy.',
            }),
          }
        item.status = 'waived'
      }
      for (const resolution of body.taskResolutions ?? []) {
        const task = tasks.get(resolution.taskId)
        if (!task)
          return {
            data: null,
            error: getError('projects/invalid-request', {
              description: `Unknown Task in this Run: ${resolution.taskId}`,
            }),
          }
        task.status = resolution.status
        for (const alias of task.aliases ?? [task.id]) {
          const previous = taskResolutions.get(alias)
          if (previous && previous.status !== resolution.status)
            return {
              data: null,
              error: getError('projects/invalid-request', {
                description:
                  'Conflicting resolutions for the same semantic Task.',
              }),
            }
          taskResolutions.set(alias, { ...resolution, taskId: alias })
        }
      }
      const blockers = resolveResultCompletionBlockers(
        completionState,
        body.result ?? 'completed',
        finalizerId
      )
      const effectiveBlockers =
        body.result === 'interrupted'
          ? blockers.filter((blocker) => blocker.kind !== 'executions')
          : blockers
      if (effectiveBlockers.length)
        return {
          data: null,
          error: getError('projects/completion-blocked', {
            blockers: effectiveBlockers.map((blocker) => ({
              ...blocker,
              resolve:
                blocker.kind === 'tasks'
                  ? 'Provide final taskResolutions or use a non-success result.'
                  : blocker.kind === 'executions'
                    ? 'Finish child Executions before finalizing the shared Run.'
                    : blocker.kind === 'checks'
                      ? 'Record a passing result or provide a permitted waiver.'
                      : blocker.kind === 'criteria'
                        ? 'Pass or explicitly waive required acceptance criteria.'
                        : blocker.kind === 'run-transition'
                          ? 'Enter verifying before claiming successful completion.'
                          : 'Resolve the semantic requirement or record a non-success result.',
            })),
          }),
        }
      const finalization: NonNullable<RunRow['finalization']> = {
        state: 'terminal',
        idempotentReplay: false,
        issueLifecycle: 'unchanged',
        issueLifecycleReason: null,
        previousIssueState: store.issue.status,
        finalIssueState: store.issue.status,
        issueCategory: null,
      }
      if (body.supersededByRunId) {
        const successor = transaction
          ? await transaction.run.findFirst({
              where: { tenantId: resolved.data.id, id: body.supersededByRunId },
            })
          : await repository.retrieveRun(
              resolved.data.id,
              body.supersededByRunId
            )
        if (
          body.result !== 'interrupted' ||
          !successor ||
          successor.issueId !== store.run.issueId ||
          successor.id === store.run.id ||
          successor.number <= store.run.number ||
          isTerminalRunStatus(successor.status)
        )
          return {
            data: null,
            error: getError('projects/invalid-request', {
              description:
                'Supersession requires a newer nonterminal Run on the same Issue and an interrupted outcome.',
            }),
          }
        finalization.supersededByRunId = successor.id
      }
      if (
        body.result === 'completed' &&
        (completionState.policy?.closePolicy ?? 'on-run-complete') ===
          'on-run-complete'
      ) {
        if (await store.hasCompetingRun()) {
          finalization.issueLifecycle = 'blocked'
          finalization.issueLifecycleReason =
            'Another nonterminal Run owns outstanding work.'
        } else {
          const transition = await issues.transitionForDelivery(
            organizationId,
            run.data.issueId,
            'completed',
            store.issueTransaction,
            humanUserId
          )
          if (transition.error) {
            finalization.issueLifecycle = 'blocked'
            finalization.issueLifecycleReason = transition.error.message
          } else {
            finalization.issueLifecycle = 'completed'
            finalization.finalIssueState = transition.data.status
            finalization.issueCategory = 'completed'
          }
        }
      }
      const row = await store.complete(now(), {
        result: body.result ?? undefined,
        completionSummary: body.completionSummary ?? undefined,
        finalizingExecutionId: finalizerId,
        requestedFinalizerId: body.finalizingExecutionId ?? null,
        humanUserId,
        taskResolutions: [...taskResolutions.values()],
        waivers: body.waivers,
        cancelChildren: body.cancelChildren,
        verificationSnapshot: {
          policy: resolveEffectiveRunTrackingPolicy(
            completionState.run,
            completionState.policy ?? null
          ).verificationPolicy,
          outcome: verificationOutcome(completionState),
          checks: completionState.checks.map((check) => ({ ...check })),
        },
        finalization,
        unresolvedWorkSnapshot: {
          tasks: (completionState.taskAttempts ?? []).filter(
            (task) => !['completed', 'canceled'].includes(task.status)
          ),
          checks: completionState.checks.filter(
            (check) => !['passed', 'waived'].includes(check.status)
          ),
          criteria: completionState.criteria.filter(
            (criterion) => !['passed', 'waived'].includes(criterion.status)
          ),
          steps: (completionState.steps ?? []).filter((step) =>
            ['blocked', 'failed'].includes(step.status)
          ),
        },
      })
      return { data: serializeRun(row), error: null }
    },
    transaction,
    systemInterruption && !body.supersededByRunId
  )
  if (result?.error?.code === 'projects/completion-blocked')
    log.info(
      { runId, blockers: result.error.blockers },
      'delivery.finalization.blocked'
    )
  let docsReflex: DocsCheckpointResult | undefined
  if (result?.data) {
    if (result.data.result === 'completed' && !transaction) {
      try {
        if (body.docs && !result.data.finalization?.idempotentReplay) {
          const checkpoint = await recordDocsCheckpoint(
            organizationId,
            result.data.projectId,
            { ...body.docs, runId, checkpoint: 'completion' }
          )
          if (checkpoint.error) {
            log.warn(
              { runId, code: checkpoint.error.code },
              'docs.needs-attention'
            )
            throw new Error('Final Docs observation could not be saved.')
          }
        }
        docsReflex = await finalizeRunDocs(
          organizationId,
          result.data.projectId,
          runId
        )
      } catch (error) {
        log.warn(
          { runId, error: error instanceof Error ? error.name : 'unknown' },
          'docs.needs-attention'
        )
        docsReflex = {
          object: 'projects.docs-checkpoint',
          dirty: true,
          status: 'needs-attention',
          published: [],
          warnings: [
            'Docs reconciliation failed; saved observations can retry.',
          ],
          additionalMcpCalls: 0,
        }
      }
    }
    log.info(
      { runId, result: result.data.result },
      result.data.finalization?.idempotentReplay
        ? 'delivery.finalization.idempotent_replay'
        : 'delivery.finalization.succeeded'
    )
    if (result.data.finalization?.issueLifecycle === 'blocked')
      log.warn(
        { runId, issueId: result.data.issueId },
        'issue.lifecycle_transition_blocked'
      )
    if (
      result.data.result === 'interrupted' &&
      !result.data.finalization?.idempotentReplay
    )
      log.info({ runId }, 'delivery.interrupted')
  }
  return (
    (result?.data && docsReflex
      ? { data: { ...result.data, docsReflex }, error: null }
      : result) ?? {
      data: null,
      error: getError(
        systemInterruption
          ? 'projects/completion-blocked'
          : 'projects/run-not-found'
      ),
    }
  )
}

export async function retryIssueLifecycle(
  organizationId: string,
  runId: string,
  actorUserId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await repository.retrieveRun(tenant.data.id, runId)
  if (run?.issueLifecycleResolution)
    return {
      data: {
        issueId: run.issueId,
        status: run.issueLifecycleResolution.finalIssueState,
      },
      error: null,
    }
  if (
    !run ||
    run.result !== 'completed' ||
    run.finalization?.issueLifecycle !== 'blocked'
  )
    return { data: null, error: getError('projects/invalid-request') }
  return (
    (await repository.withRunCompletionWrite(
      tenant.data.id,
      runId,
      async (store) => {
        if (await store.hasIssueResolution())
          return {
            data: { issueId: run.issueId, status: store.issue.status },
            error: null,
          }
        if (await store.hasCompetingRun())
          return { data: null, error: getError('projects/completion-blocked') }
        const transition = await issues.transitionForDelivery(
          organizationId,
          run.issueId,
          'completed',
          store.issueTransaction,
          actorUserId
        )
        if (transition.error) return transition
        await store.recordIssueRetry(
          generateId('deliveryEvent'),
          now(),
          actorUserId,
          transition.data.status
        )
        return {
          data: { issueId: run.issueId, status: transition.data.status },
          error: null,
        }
      }
    )) ?? { data: null, error: getError('projects/run-not-found') }
  )
}
