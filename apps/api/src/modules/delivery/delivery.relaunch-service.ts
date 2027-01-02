import {
  delegateStartPayloadSchema,
  delegationRoleSchema,
  relaunchExecutionInputSchema,
  type RelaunchExecutionInput,
  type RelaunchExecutionResult,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { PersonProof } from '../agent-sessions/agent-session.owner.js'
import type { ServiceResult } from '../../http/result.js'
import {
  cancelExecution,
  submitDaemonCommand,
} from './delivery.commands-service.js'
import * as repository from './delivery.commands-repository.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'
import { resolveAvailableTargetMachine } from './delivery.machine-service.js'
import { createDelegation } from './delivery.managed-delegation-service.js'
import { createDelegationBodySchema } from './delivery.schemas.js'
import { resolveEnabledTenant } from './delivery.service.js'

const refuse = (message: string, param?: string) => ({
  data: null,
  error: getError('projects/invalid-request', {
    message,
    description: message,
    ...(param ? { param } : {}),
  }),
})

const isEnded = (execution: {
  status: string
  finishedAt: bigint | null
  sessionOutcome: string | null
}) =>
  execution.finishedAt !== null ||
  execution.sessionOutcome !== null ||
  isTerminalExecutionStatus(execution.status)

/**
 * A person asks for a fresh attempt at an ended worker. The new attempt keeps
 * the Brief, role, Run, parent, machine, folder and claim details of the old
 * one, and may run on another model. It starts through the same daemon
 * command channel the first start used, so it only works for workers that were
 * started remotely; a worker started on its own computer is relaunched there.
 */
export async function relaunchExecution(
  organizationId: string,
  executionId: string,
  rawInput: RelaunchExecutionInput,
  callerExecutionId?: string,
  /** What the request proves about the person of the new attempt. */
  proof?: PersonProof
): Promise<ServiceResult<RelaunchExecutionResult>> {
  // Workers relaunch through `876 delegate`; this is the person's button.
  if (callerExecutionId)
    return { data: null, error: getError('projects/forbidden') }
  const input = relaunchExecutionInputSchema.parse(rawInput)
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  return repository.withRelaunchLock(tenantId, executionId, async () => {
    const source = await repository.findRelaunchSource(tenantId, executionId)
    if (!source) return { data: null, error: getError('projects/not-found') }
    const { execution, start, claim, newer } = source

    if (!isEnded(execution)) return refuse('This agent is still running.')
    if (
      execution.status === 'completed' ||
      execution.sessionOutcome === 'completed'
    )
      return refuse(
        'This agent finished its work, so there is nothing to retry.'
      )
    // An independent orchestrator is retried as one: it has a launcher, or no
    // session launched it, and never a parent.
    const independent =
      !execution.parentExecutionId &&
      execution.role === 'orchestrator' &&
      (Boolean(execution.launchedByExecutionId) ||
        Boolean(execution.sourceRef?.startsWith('delegation:')))
    if ((!execution.parentExecutionId && !independent) || !execution.briefId)
      return refuse('Only a delegated worker with a Brief can be retried here.')
    const launcherId =
      execution.parentExecutionId ?? execution.launchedByExecutionId
    // One relaunch per ended attempt: a second press finds the first one.
    const clientRequestId = `relaunch:${execution.id}`
    const ownRef = `delegation:${launcherId ?? 'independent'}:${clientRequestId}`
    if (newer && newer.sourceRef !== ownRef)
      return refuse('A newer attempt at this work already exists.')
    if (newer) {
      const started = await repository.findDelegateStart(tenantId, newer.id)
      if (started)
        return {
          data: {
            executionId: newer.id,
            previousExecutionId: execution.id,
            commandId: started.id,
            machineLabel: started.machineLabel ?? '',
            harness: null,
            model: null,
          },
          error: null,
        }
      return refuse(
        'The retry of this agent could not start. Retry it from its own row.'
      )
    }
    const payload = start
      ? delegateStartPayloadSchema.safeParse(start.payload)
      : null
    if (!start || !payload?.success)
      return refuse(
        'This agent was started on its own computer, so retry it from there.'
      )

    // Check the machine before creating anything, so an offline machine
    // leaves no queued attempt behind.
    const machine = await resolveAvailableTargetMachine(
      tenantId,
      start.machineId
    )
    if (machine.error) return machine

    const previousModel = execution.rawModelIdentifier ?? execution.modelKey
    const sameModel = !input.model || input.model === previousModel
    const model = input.model ?? previousModel ?? undefined
    // A new model without a harness lets the daemon pick the route for it,
    // rather than forcing it onto the old harness.
    const harness =
      input.harness ??
      (sameModel ? (execution.harnessKey ?? undefined) : undefined)
    // Effort names differ by model, so a new model gets its default.
    const effort =
      input.effort ??
      (sameModel ? (execution.rawReasoningEffort ?? undefined) : undefined)
    const sameHarness = (harness ?? null) === execution.harnessKey
    const role = delegationRoleSchema.safeParse(execution.role)

    const created = await createDelegation(
      organizationId,
      createDelegationBodySchema.parse({
        ...(launcherId ? { parentExecutionId: launcherId } : {}),
        ...(independent ? { independent: true } : {}),
        briefId: execution.briefId,
        runId: execution.runId,
        ...(role.success ? { role: role.data } : {}),
        ...(harness || model || effort
          ? {
              target: {
                ...(harness ? { harness } : {}),
                ...(model ? { model } : {}),
                ...(effort ? { effort } : {}),
              },
            }
          : {}),
        clientRequestId,
        machineId: start.machineId,
        // An account label belongs to its harness.
        ...(sameHarness && claim?.accountLabel
          ? { accountLabel: claim.accountLabel }
          : {}),
        ...(claim?.repository ? { repository: claim.repository } : {}),
        ...(claim?.branch ? { branch: claim.branch } : {}),
      }),
      null,
      input.actorUserId,
      undefined,
      undefined,
      proof
    )
    if (created.error) return created

    // Same folder and setup; the report path belonged to the old attempt,
    // so the daemon picks a new one.
    const old = payload.data
    const started = await submitDaemonCommand(organizationId, {
      kind: 'delegate_start',
      machine: start.machineId,
      executionId: created.data.executionId,
      runId: created.data.runId,
      cwd: old.cwd,
      ...(old.install !== undefined ? { install: old.install } : {}),
      ...(old.worktree !== undefined ? { worktree: old.worktree } : {}),
      ...(old.worktreeSetup ? { worktreeSetup: old.worktreeSetup } : {}),
      ...(old.maxRuntimeMs !== undefined
        ? { maxRuntimeMs: old.maxRuntimeMs }
        : {}),
      ...(old.grants !== undefined ? { grants: old.grants } : {}),
      ...(old.capabilities !== undefined
        ? { capabilities: old.capabilities }
        : {}),
      ...(launcherId ? { requestedByExecutionId: launcherId } : {}),
    })
    if (started.error) {
      // Never leave a queued attempt nobody will start. The ended attempt
      // shows as a launch that could not start, and its own Retry finds the
      // first start through it.
      await cancelExecution(organizationId, created.data.executionId, {
        reason: `Retry could not start: ${started.error.message}`,
      })
      await repository.recordRetryNotStarted(tenantId, created.data.executionId)
      return started
    }

    return {
      data: {
        executionId: created.data.executionId,
        previousExecutionId: execution.id,
        commandId: started.data.id,
        machineLabel:
          started.data.machineLabel ?? machine.data.label ?? start.machineId,
        harness: created.data.harness ?? harness ?? null,
        model: created.data.model ?? model ?? null,
      },
      error: null,
    }
  })
}
