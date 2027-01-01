import { createHash } from 'node:crypto'
import {
  DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS,
  DEFAULT_SCRIPT_JOB_CLASS,
  MAX_DAEMON_OUTPUT_TAIL_CHARS,
  cancelCommandPayloadSchema,
  cancelExecutionInputSchema,
  daemonCommandResultSchema,
  daemonCommandStatusSchema,
  delegateStartPayloadSchema,
  heavyJobPayloadSchema,
  remoteRepositoryUrlSchema,
  type AckDaemonCommandInput,
  type AckDaemonCommandResponse,
  type CancelDaemonCommand,
  type CancelExecutionInput,
  type CancelExecutionResult,
  type DaemonCommand,
  type DaemonCommandResult,
  type ReportDaemonCommandResultInput,
  type SubmitDelegateStartInput,
  type SubmitHeavyJobInput,
  submitDelegateStartSchema,
  submitHeavyJobSchema,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { providers } from '../../providers/index.js'
import { resolveAvailableTargetMachine } from './delivery.machine-service.js'
import * as machineRepository from './delivery.machine-repository.js'
import { resolveEnabledTenant } from './delivery.service.js'
import * as repository from './delivery.commands-repository.js'

const COMMAND_PICKUP_GRACE_SECONDS = 120

const hash = (value: string) => createHash('sha256').update(value).digest('hex')

type CommandRow = NonNullable<
  Awaited<ReturnType<typeof repository.retrieveDaemonCommand>>
>

export function serializeDaemonCommand(
  row: CommandRow,
  now = nowUnixSeconds()
): DaemonCommand {
  const parsedStatus = daemonCommandStatusSchema.parse(row.status)
  const effectiveStatus =
    parsedStatus === 'pending' && Number(row.expiresAt) <= now
      ? 'expired'
      : parsedStatus
  const base = {
    object: 'daemon-command' as const,
    id: row.id,
    machineId: row.machineId,
    machineLabel: row.machineLabel,
    status: effectiveStatus,
    requestedByExecutionId: row.requestedByExecutionId,
    createdAt: Number(row.createdAt),
    acknowledgedAt:
      row.acknowledgedAt === null ? null : Number(row.acknowledgedAt),
    startedAt: row.startedAt === null ? null : Number(row.startedAt),
    finishedAt: row.finishedAt === null ? null : Number(row.finishedAt),
    expiresAt: Number(row.expiresAt),
  }
  if (row.kind === 'resume') {
    return {
      ...base,
      kind: 'resume',
      executionId: row.executionId ?? '',
      runId: row.runId ?? '',
    }
  }
  if (row.kind === 'delegate_start') {
    return {
      ...base,
      kind: 'delegate_start',
      executionId: row.executionId ?? '',
      runId: row.runId ?? null,
      payload: delegateStartPayloadSchema.parse(row.payload),
      result: row.result ? daemonCommandResultSchema.parse(row.result) : null,
    }
  }
  if (row.kind === 'cancel') {
    return {
      ...base,
      kind: 'cancel',
      executionId: row.executionId ?? '',
      runId: row.runId ?? null,
      payload: cancelCommandPayloadSchema.parse(row.payload),
      result: row.result ? daemonCommandResultSchema.parse(row.result) : null,
    }
  }
  return {
    ...base,
    kind: 'heavy_job',
    payload: heavyJobPayloadSchema.parse(row.payload),
    result: row.result ? daemonCommandResultSchema.parse(row.result) : null,
  }
}

async function verifyOptionalMachineToken(
  tenantId: string,
  machineId: string,
  token: string | null
): Promise<ProjectsError | null> {
  if (token === null) return null
  if (
    !token ||
    !(await machineRepository.findMachineCredential(
      tenantId,
      machineId,
      hash(token)
    ))
  )
    return getError('projects/forbidden')
  return null
}

function mapTransitionError(
  status: 'not-found' | 'forbidden' | 'terminal' | 'conflict'
): ProjectsError {
  if (status === 'not-found') return getError('projects/daemon-command-not-found')
  if (status === 'forbidden') return getError('projects/forbidden')
  if (status === 'terminal') return getError('projects/daemon-command-terminal')
  return getError('projects/daemon-command-conflict')
}

const DELEGATE_START_TTL_SECONDS = 300

export async function submitDaemonCommand(
  organizationId: string,
  rawInput: SubmitHeavyJobInput | SubmitDelegateStartInput,
  callerExecutionId?: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<DaemonCommand>> {
  if ((rawInput as { kind?: unknown })?.kind === 'delegate_start') {
    const input = submitDelegateStartSchema.parse(rawInput)
    if (
      callerExecutionId &&
      input.requestedByExecutionId &&
      input.requestedByExecutionId !== callerExecutionId
    )
      return { data: null, error: getError('projects/forbidden') }

    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) return tenant

    const target = await resolveAvailableTargetMachine(
      tenant.data.id,
      input.machine,
      now
    )
    if (target.error) return target

    const execution = await repository.findExecutionById(
      tenant.data.id,
      input.executionId
    )
    if (!execution)
      return { data: null, error: getError('projects/not-found') }

    const payload = delegateStartPayloadSchema.parse({
      executionId: input.executionId,
      cwd: input.cwd,
      ...(input.install !== undefined ? { install: input.install } : {}),
      ...(input.worktree !== undefined ? { worktree: input.worktree } : {}),
      ...(input.worktreeSetup ? { worktreeSetup: input.worktreeSetup } : {}),
      ...(input.maxRuntimeMs !== undefined
        ? { maxRuntimeMs: input.maxRuntimeMs }
        : {}),
      ...(input.maxWaitMs !== undefined ? { maxWaitMs: input.maxWaitMs } : {}),
      ...(input.reportPath !== undefined
        ? { reportPath: input.reportPath }
        : {}),
      ...(input.grants !== undefined ? { grants: input.grants } : {}),
      ...(input.capabilities !== undefined
        ? { capabilities: input.capabilities }
        : {}),
    })
    const row = await repository.createDaemonCommand({
      id: generateId('daemonCommand'),
      tenantId: tenant.data.id,
      machineId: target.data.id,
      machineLabel: target.data.label,
      kind: 'delegate_start',
      requestedByExecutionId:
        callerExecutionId ?? input.requestedByExecutionId ?? null,
      executionId: execution.id,
      runId: input.runId ?? execution.runId,
      payload,
      now: BigInt(now),
      expiresAt: BigInt(now + DELEGATE_START_TTL_SECONDS),
    })
    return { data: serializeDaemonCommand(row, now), error: null }
  }

  const input = submitHeavyJobSchema.parse(rawInput)
  if (
    callerExecutionId &&
    input.requestedByExecutionId &&
    input.requestedByExecutionId !== callerExecutionId
  )
    return { data: null, error: getError('projects/forbidden') }

  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant

  const target = await resolveAvailableTargetMachine(
    tenant.data.id,
    input.machine,
    now
  )
  if (target.error) return target

  let resolvedRepoId: string | null = input.repositoryId ?? null
  let resolvedRepoUrl: string | undefined = input.repositoryUrl
  if (input.repositoryId) {
    const repo = await repository.findRepositoryById(
      tenant.data.id,
      input.repositoryId
    )
    if (!repo)
      return { data: null, error: getError('projects/repository-not-found') }
    resolvedRepoId = repo.id
    resolvedRepoUrl = input.repositoryUrl ?? repo.url ?? undefined
  } else if (input.repositoryUrl) {
    const repo = await repository.findRepositoryByUrl(
      tenant.data.id,
      input.repositoryUrl
    )
    if (repo) resolvedRepoId = repo.id
  }

  const parsedUrl = remoteRepositoryUrlSchema.safeParse(resolvedRepoUrl)
  if (!parsedUrl.success) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'repositoryUrl',
        message: 'Target repository has no valid remote URL.',
      }),
    }
  }

  const workspaceFilter = input.workspaceFilter ?? null
  const targets = input.targets ?? []
  const maxWaitMs = input.maxWaitMs ?? DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS
  const payload = heavyJobPayloadSchema.parse({
    repositoryId: resolvedRepoId,
    repositoryUrl: parsedUrl.data,
    commitSha: input.commitSha,
    script: input.script,
    jobClass: input.jobClass ?? DEFAULT_SCRIPT_JOB_CLASS[input.script],
    workspaceFilter,
    targets,
    key:
      input.key ??
      (workspaceFilter ? `${input.script}:${workspaceFilter}` : `remote:${input.script}`),
    maxWaitMs,
  })
  const expiresAt = now + Math.ceil(maxWaitMs / 1000) + COMMAND_PICKUP_GRACE_SECONDS
  const row = await repository.createDaemonCommand({
    id: generateId('daemonCommand'),
    tenantId: tenant.data.id,
    machineId: target.data.id,
    machineLabel: target.data.label,
    kind: 'heavy_job',
    requestedByExecutionId:
      callerExecutionId ?? input.requestedByExecutionId ?? null,
    executionId: null,
    runId: null,
    payload,
    now: BigInt(now),
    expiresAt: BigInt(expiresAt),
  })
  return { data: serializeDaemonCommand(row, now), error: null }
}

export async function listMachineCommands(
  organizationId: string,
  machineId: string,
  machineToken: string | null = null,
  now = nowUnixSeconds()
): Promise<ServiceResult<DaemonCommand[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  // The daemon polls this: ask only whether the machine is there.
  if (!(await machineRepository.machineExists(tenant.data.id, machineId)))
    return { data: null, error: getError('projects/machine-not-found') }
  if (!(await machineRepository.hasActiveMachineEnrollment(tenant.data.id, machineId)))
    return { data: null, error: getError('projects/forbidden') }
  const tokenError = await verifyOptionalMachineToken(
    tenant.data.id,
    machineId,
    machineToken
  )
  if (tokenError) return { data: null, error: tokenError }

  const [capabilities, rows] = await Promise.all([
    providers.runtimeFeatures.getCapabilities(organizationId),
    repository.listPendingMachineCommands(
      tenant.data.id,
      machineId,
      BigInt(now)
    ),
  ])
  const visible = rows.filter(
    (row) => row.kind !== 'resume' || capabilities.remoteContinue
  )
  return {
    data: visible.map((row) => serializeDaemonCommand(row, now)),
    error: null,
  }
}

export async function retrieveDaemonCommand(
  organizationId: string,
  commandId: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<DaemonCommand>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const row = await repository.retrieveDaemonCommand(tenant.data.id, commandId)
  if (!row)
    return { data: null, error: getError('projects/daemon-command-not-found') }
  return { data: serializeDaemonCommand(row, now), error: null }
}

export async function acknowledgeDaemonCommand(
  organizationId: string,
  commandId: string,
  input: AckDaemonCommandInput,
  machineToken: string | null = null,
  now = nowUnixSeconds()
): Promise<ServiceResult<AckDaemonCommandResponse>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (machineToken !== null) {
    const existing = await repository.retrieveDaemonCommand(
      tenant.data.id,
      commandId
    )
    if (!existing)
      return { data: null, error: getError('projects/daemon-command-not-found') }
    const tokenError = await verifyOptionalMachineToken(
      tenant.data.id,
      existing.machineId,
      machineToken
    )
    if (tokenError) return { data: null, error: tokenError }
  }
  const capabilities = await providers.runtimeFeatures.getCapabilities(
    organizationId
  )
  const outcome = await repository.acknowledgeDaemonCommand({
    tenantId: tenant.data.id,
    commandId,
    expectedMachineId: input.machineId,
    remoteContinueEnabled: capabilities.remoteContinue,
    now: BigInt(now),
  })
  if (outcome.status !== 'ok')
    return { data: null, error: mapTransitionError(outcome.status) }
  return {
    data: {
      acknowledged: true,
      command: serializeDaemonCommand(outcome.row, now),
    },
    error: null,
  }
}

export async function reportDaemonCommandResult(
  organizationId: string,
  commandId: string,
  input: ReportDaemonCommandResultInput,
  machineToken: string | null = null,
  now = nowUnixSeconds()
): Promise<ServiceResult<DaemonCommand>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (machineToken !== null) {
    const existing = await repository.retrieveDaemonCommand(
      tenant.data.id,
      commandId
    )
    if (!existing)
      return { data: null, error: getError('projects/daemon-command-not-found') }
    const tokenError = await verifyOptionalMachineToken(
      tenant.data.id,
      existing.machineId,
      machineToken
    )
    if (tokenError) return { data: null, error: tokenError }
  }

  let result: DaemonCommandResult | null = null
  if (input.status !== 'running') {
    const exitCode =
      input.exitCode !== undefined
        ? input.exitCode
        : input.status === 'succeeded'
          ? 0
          : input.status === 'busy'
            ? 75
            : null
    const busy =
      input.status === 'busy' || input.busy === true || exitCode === 75
    result = {
      exitCode,
      busy,
      outputTail:
        input.outputTail !== undefined && input.outputTail !== null
          ? input.outputTail.slice(-MAX_DAEMON_OUTPUT_TAIL_CHARS)
          : null,
      worktreeRemoved: input.worktreeRemoved ?? null,
      error:
        input.error ??
        (input.status === 'busy' ? 'Target machine heavy queue is busy.' : null),
      ...(input.delegation !== undefined ? { delegation: input.delegation } : {}),
    }
  }

  const outcome = await repository.recordDaemonCommandResult({
    tenantId: tenant.data.id,
    commandId,
    expectedMachineId: input.machineId,
    status: input.status,
    result,
    now: BigInt(now),
  })
  if (outcome.status !== 'ok')
    return { data: null, error: mapTransitionError(outcome.status) }
  return { data: serializeDaemonCommand(outcome.row, now), error: null }
}

const CANCEL_COMMAND_TTL_SECONDS = 300

export async function cancelExecution(
  organizationId: string,
  executionId: string,
  rawInput: CancelExecutionInput = {},
  callerExecutionId?: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<CancelExecutionResult>> {
  const input = cancelExecutionInputSchema.parse(rawInput ?? {})
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant

  const reason = input.reason?.trim() || 'Cancelled remotely.'
  const outcome = await repository.cancelExecutionWithCommands({
    tenantId: tenant.data.id,
    executionId,
    reason,
    requestedByExecutionId: callerExecutionId ?? null,
    cancelCommandId: generateId('daemonCommand'),
    now: BigInt(now),
    expiresAt: BigInt(now + CANCEL_COMMAND_TTL_SECONDS),
  })
  if (outcome.status === 'not-found')
    return { data: null, error: getError('projects/not-found') }
  const { closeRunsOfEndedSessionsSafely } =
    await import('./delivery.run-auto-close.js')
  await closeRunsOfEndedSessionsSafely(tenant.data.id, [outcome.executionId])
  if (outcome.status === 'already-ended') {
    return {
      data: {
        executionId: outcome.executionId,
        status:
          outcome.executionStatus === 'cancelled'
            ? 'canceled'
            : outcome.executionStatus,
        alreadyEnded: true,
        cancelledCommands: outcome.cancelledCommands,
        cancelCommand: null,
        ownerMachineId: null,
        action: 'already_ended',
      },
      error: null,
    }
  }
  const serializedCancel = outcome.cancelCommand
    ? (serializeDaemonCommand(outcome.cancelCommand, now) as CancelDaemonCommand)
    : null
  return {
    data: {
      executionId: outcome.executionId,
      status: 'canceled',
      alreadyEnded: false,
      cancelledCommands: outcome.cancelledCommands,
      cancelCommand: serializedCancel,
      ownerMachineId: outcome.ownerMachineId,
      action: outcome.action,
    },
    error: null,
  }
}
