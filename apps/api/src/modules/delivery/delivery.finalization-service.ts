import {
  decodeRunFinalizationSnapshot,
  DOCS_MESSAGES,
  isSemanticTaskClass,
  runStatusSchema,
} from '@876/projects/contracts'
import { redactSecretsIn } from '@876/projects/secret-shapes'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as behaviour from '../behaviour/index.js'
import * as issues from '../issues/index.js'
import { reconcileAgentNotifications } from './delivery.agent-notifications.js'
import * as repository from './delivery.repository.js'
import {
  isSettledTaskStatus,
  docsAssessmentWarning,
  resolveFinalizationReadiness,
  resolveResultCompletionBlockers,
  resolveEffectiveRunTrackingPolicy,
  verificationOutcome,
} from './delivery.completion.js'
import {
  canTransitionRun,
  completionRefusal,
  completionSteps,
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
  submitted: CompleteRunBody = {},
  humanUserId: string | null = null,
  systemInterruption = false,
  transaction?: Prisma.TransactionClient,
  // Server-side completion (e.g. run.finalize after a merged PR) with no human
  // or execution actor: recorded as actorType system, never as a user.
  systemActor = false,
  /** A session off this Run that closed it; recorded as who did. */
  closedByExecutionId: string | null = null,
  // PR finalize handles Issue transitions from the explicit delivery list.
  pullRequest?: { preserveRoot: boolean }
): Promise<ServiceResult<SerializedRun>> {
  const body: CompleteRunBody = {
    ...submitted,
    completionSummary: redactSecretsIn(submitted.completionSummary),
  }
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
  } else if (
    !body.finalizingExecutionId &&
    !humanUserId &&
    !systemInterruption &&
    !systemActor
  )
    return {
      data: null,
      error: getError('projects/execution-required', {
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
      // A successful completion of a ready or implementing Run enters
      // verifying itself. Every check below judges the Run as verifying, and
      // the steps are written only once all of them have passed.
      const status = runStatusSchema.parse(store.run.status)
      const steps =
        (body.result ?? 'completed') === 'completed'
          ? completionSteps(status)
          : []
      const reached = steps.at(-1) ?? status
      if (
        (body.result ?? 'completed') === 'completed' &&
        !canTransitionRun(reached, 'completed')
      )
        return {
          data: null,
          error: getError('projects/invalid-run-transition', {
            description: completionRefusal(status),
          }),
        }
      const completionState = await store.state('tracking')
      completionState.run.status = reached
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
      // Tasks workers left open must not hold a finished Run: a human, a
      // server-side finalization or an explicit request closes them as
      // canceled and the finalization records them as unfinished work.
      const unfinishedTasks: NonNullable<
        typeof completionState.taskAttempts
      >[number][] = []
      if (
        (body.result ?? 'completed') === 'completed' &&
        (humanUserId || systemActor || body.recordOpenTasksUnfinished)
      )
        for (const task of completionState.taskAttempts ?? []) {
          if (
            !isSemanticTaskClass(task.taskClass) ||
            isSettledTaskStatus(task.status)
          )
            continue
          unfinishedTasks.push({ ...task })
          task.status = 'canceled'
          for (const alias of task.aliases ?? [task.id])
            taskResolutions.set(alias, {
              taskId: alias,
              status: 'canceled',
              reason: 'Left open by a worker when the Run finished.',
            })
        }
      const blockers = resolveResultCompletionBlockers(
        completionState,
        body.result ?? 'completed',
        finalizerId
      )
      const openBriefsReason = pullRequest
        ? 'Delivery confirmed by the merged pull request.'
        : body.openBriefsReason
      const openBriefs = openBriefsReason
        ? blockers.find((blocker) => blocker.kind === 'briefs')
        : undefined
      const effectiveBlockers = blockers.filter(
        (blocker) =>
          blocker !== openBriefs &&
          !(body.result === 'interrupted' && blocker.kind === 'executions')
      )
      if (effectiveBlockers.length)
        return {
          data: null,
          error: getError('projects/completion-blocked', {
            blockers: effectiveBlockers.map((blocker) => ({
              ...blocker,
              resolve:
                blocker.kind === 'tasks'
                  ? 'Provide final taskResolutions or use a non-success result.'
                  : blocker.kind === 'briefs'
                    ? 'Finish these Briefs, or give openBriefsReason to complete the Run without them.'
                    : blocker.kind === 'executions'
                      ? 'Finish child Executions before finalizing the shared Run.'
                      : blocker.kind === 'checks'
                        ? 'Record a passing result or provide a permitted waiver.'
                        : blocker.kind === 'criteria'
                          ? 'Pass or explicitly waive required acceptance criteria.'
                          : blocker.kind === 'run-transition'
                            ? 'Enter verifying before claiming successful completion.'
                            : blocker.kind === 'docs-gate-contracts'
                              ? DOCS_MESSAGES.contractBlocker.replace(
                                  '{n}',
                                  String(blocker.ids.length)
                                )
                              : blocker.kind === 'docs-gate-all'
                                ? DOCS_MESSAGES.gateAll.replace(
                                    '{n}',
                                    String(blocker.ids.length)
                                  )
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
      if (body.result === 'completed') {
        const warnings: string[] = []
        const warning = docsAssessmentWarning(completionState)
        if (warning) warnings.push(warning)
        const hasBehaviourDeclaration =
          (body.behaviourChanges?.length ?? 0) > 0 ||
          Boolean(body.noBehaviourChangeReason?.trim())
        if (!hasBehaviourDeclaration) {
          const behaviourNotice =
            await behaviour.checkRunMissingBehaviourChangeNotice({
              tenantId: resolved.data.id,
              projectId: store.run.projectId,
              runId: store.run.id,
              issueId: store.run.issueId,
              touchedEntityIds: (completionState.touchedEntities ?? []).map(
                (entry) => entry.entityId
              ),
            })
          if (behaviourNotice) warnings.push(behaviourNotice)
        }
        if (warnings.length > 0) finalization.warnings = warnings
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
        !pullRequest &&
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
        steps,
        result: body.result ?? undefined,
        completionSummary: openBriefs
          ? `${body.completionSummary}\n\nCompleted with unfinished Briefs (${openBriefs.ids.join(', ')}): ${openBriefsReason}`
          : (body.completionSummary ?? undefined),
        finalizingExecutionId: finalizerId,
        preserveRoot: pullRequest?.preserveRoot,
        requestedFinalizerId: body.finalizingExecutionId ?? null,
        closedByExecutionId,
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
          tasks: [
            ...unfinishedTasks,
            // A skipped to-do holds nothing, but its work was not done.
            ...(completionState.taskAttempts ?? []).filter(
              (task) => !['completed', 'canceled'].includes(task.status)
            ),
          ],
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
  if (result?.data) {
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
    if (
      !transaction &&
      result.data.result === 'completed' &&
      !result.data.finalization?.idempotentReplay
    ) {
      const completionActor = humanUserId
        ? {
            kind: 'person' as const,
            userId: humanUserId,
            executionId: null,
            delegatedProjectId: null,
            organizationId,
          }
        : (body.finalizingExecutionId ?? closedByExecutionId)
          ? {
              kind: 'agent' as const,
              userId: null,
              executionId: body.finalizingExecutionId ?? closedByExecutionId,
              delegatedProjectId: result.data.projectId,
              organizationId,
            }
          : {
              kind: 'service' as const,
              userId: null,
              executionId: null,
              delegatedProjectId: null,
              organizationId,
            }
      if (body.behaviourChanges?.length) {
        for (const change of body.behaviourChanges) {
          await behaviour
            .createBehaviourChange(
              completionActor,
              organizationId,
              result.data.projectId,
              {
                ...change,
                issueId: change.issueId ?? result.data.issueId,
              }
            )
            .catch(() => null)
        }
      } else if (body.noBehaviourChangeReason?.trim()) {
        await behaviour
          .recordInternalOnlyBehaviourNote({
            tenantId: resolved.data.id,
            projectId: result.data.projectId,
            runId: result.data.id,
            issueId: result.data.issueId,
            reason: body.noBehaviourChangeReason.trim(),
            actor: completionActor,
          })
          .catch(() => null)
      }
      const { cascadeRunCompletedSafely } =
        await import('./delivery.status-cascade.js')
      await cascadeRunCompletedSafely(resolved.data.id, result.data.id, {
        organizationId,
        skipIssueTransition: true,
        cascadeGoal: result.data.finalization?.issueLifecycle === 'completed',
      })
      await reconcileAgentNotifications(resolved.data.id, result.data.id)
    }
    // This completion closed the Issue, which other Runs may also name.
    if (
      !transaction &&
      result.data.finalization &&
      !result.data.finalization.idempotentReplay &&
      result.data.finalization.previousIssueState !==
        result.data.finalization.finalIssueState
    ) {
      const { closeRunsForIssuesSafely } =
        await import('./delivery.run-auto-close.js')
      await closeRunsForIssuesSafely(organizationId, [result.data.issueId])
    }
  }
  return (
    result ?? {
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
  const result = await repository.withRunCompletionWrite(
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
  )
  if (result?.data) {
    const { cascadeGoalStatusForIssueSafely } =
      await import('./delivery.status-cascade.js')
    await cascadeGoalStatusForIssueSafely(tenant.data.id, run.issueId, {
      organizationId,
    })
    const { settleHandoffsSafely } = await import('../work-handoffs/index.js')
    await settleHandoffsSafely({
      tenantId: tenant.data.id,
      issueIds: [run.issueId],
    })
    const { closeRunsForIssuesSafely } =
      await import('./delivery.run-auto-close.js')
    await closeRunsForIssuesSafely(organizationId, [run.issueId])
  }
  return result ?? { data: null, error: getError('projects/run-not-found') }
}
