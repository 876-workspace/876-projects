import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  machineFactsSchema,
  machineInventoriesSchema,
  machineSnapshotSchema,
  t3LinkedEnvironmentSchema,
  observedProcessSchema,
  type EnrollMachine,
  type FleetAgent,
  type FleetStatus,
  type Machine,
  type MachineEnrollment,
  type MachineHeartbeat,
} from '@876/projects/contracts'
import { z } from 'zod'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as repository from './delivery.machine-repository.js'
import * as deliveryRepository from './delivery.repository.js'
import { listRouteHealth } from './delivery.route-health-service.js'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
type MachineRow = Awaited<ReturnType<typeof repository.listMachines>>[number]
type BindingRow = Awaited<
  ReturnType<typeof repository.listActiveBindings>
>[number]

/** Managed and reported agents come from bindings; the rest from the process scan. */
export function machineAgents(
  row: MachineRow,
  bindings: BindingRow[],
  executions: Map<string, { runId: string; finishedAt: bigint | null }>
): FleetAgent[] {
  const mine = bindings.filter((binding) => binding.machineId === row.id)
  const bound = new Set(mine.map((binding) => binding.executionId))
  const boundPids = new Set(mine.flatMap((binding) => binding.pid ?? []))
  const agents: FleetAgent[] = mine.map((binding) => ({
    provenance: binding.authority === 'projects' ? 'managed' : 'reported',
    harness: binding.harness,
    account: binding.account,
    model: binding.model,
    runId: binding.execution.runId,
    executionId: binding.executionId,
    pid: binding.pid,
    state: binding.runtimeStatus,
    linked: true,
    protected: false,
    startedAt: Number(
      binding.execution.startedAt ?? binding.execution.createdAt
    ),
    cwd: null,
    ...(binding.provider === 't3' || binding.harness === 't3'
      ? { t3Thread: true }
      : {}),
    ...(binding.threadRef != null ? { threadRef: binding.threadRef } : {}),
    ...(binding.runRef != null ? { runRef: binding.runRef } : {}),
  }))
  const observed = z
    .array(observedProcessSchema)
    .safeParse(row.observedProcesses ?? [])
  for (const process of observed.success ? observed.data : []) {
    if (
      (process.executionId && bound.has(process.executionId)) ||
      boundPids.has(process.pid)
    )
      continue
    const execution = process.executionId
      ? executions.get(process.executionId)
      : undefined
    agents.push({
      provenance: 'observed',
      harness: process.harness,
      account: process.account,
      model: null,
      runId: execution?.runId ?? null,
      executionId: execution ? process.executionId : null,
      pid: process.pid,
      state: execution
        ? execution.finishedAt === null
          ? 'running'
          : 'ended'
        : 'unlinked',
      linked: Boolean(execution),
      protected: process.protected,
      startedAt: null,
      cwd: process.cwd,
      ...(process.t3Thread !== undefined ? { t3Thread: process.t3Thread } : {}),
      ...(process.threadRef !== undefined
        ? { threadRef: process.threadRef }
        : {}),
      ...(process.runRef !== undefined ? { runRef: process.runRef } : {}),
    })
  }
  return agents
}

export function serializeMachine(
  row: MachineRow,
  now: number,
  detail = false,
  agents: FleetAgent[] = []
): Machine {
  const snapshot = machineSnapshotSchema.safeParse(row.snapshot)
  const t3LinkedEnvironments = z
    .array(t3LinkedEnvironmentSchema)
    .safeParse(row.t3LinkedEnvironments)
  return {
    object: 'machine',
    id: row.id,
    label: row.label,
    role: row.role,
    draining: row.draining,
    online: row.sampledAt !== null && now - Number(row.sampledAt) <= 180,
    sampledAt: row.sampledAt === null ? null : Number(row.sampledAt),
    lastHeartbeatAt:
      row.lastHeartbeatAt === null ? null : Number(row.lastHeartbeatAt),
    snapshot: snapshot.success ? snapshot.data : null,
    ...(typeof row.t3EnvironmentId === 'string' &&
    row.t3EnvironmentId.length > 0
      ? { t3EnvironmentId: row.t3EnvironmentId }
      : {}),
    ...(typeof row.t3Version === 'string' && row.t3Version.length > 0
      ? { t3Version: row.t3Version }
      : {}),
    ...(row.t3LinkedEnvironments != null && t3LinkedEnvironments.success
      ? { t3LinkedEnvironments: t3LinkedEnvironments.data }
      : {}),
    learnedLimits: [],
    agents,
    ...(detail
      ? {
          facts: machineFactsSchema.safeParse(row.facts).data ?? null,
          inventories:
            machineInventoriesSchema.safeParse(row.inventories).data ?? null,
        }
      : {}),
  }
}

export async function enrollMachine(
  organizationId: string,
  enrollment: EnrollMachine,
  presented: string | null
): Promise<ServiceResult<MachineEnrollment>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const credential =
    presented ?? `machine_${randomBytes(32).toString('base64url')}`
  const result = await repository.enrollMachine({
    tenantId: tenant.data.id,
    enrollment,
    tokenHash: hash(credential),
    presentedHash: presented ? hash(presented) : null,
    credentialId: randomUUID(),
    now: BigInt(nowUnixSeconds()),
  })
  if (result !== 'enrolled')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message:
          result === 'fingerprint-conflict'
            ? 'Machine ID belongs to a different OS fingerprint. The ~/.876 directory may have been copied; enroll this machine with its own machine-id.'
            : 'Existing machine credential is missing, invalid or revoked.',
      }),
    }
  return { data: { machineId: enrollment.machineId, credential }, error: null }
}

export async function machineHeartbeat(
  organizationId: string,
  machineId: string,
  token: string | null,
  body: MachineHeartbeat
): Promise<
  ServiceResult<{
    draining: boolean
    repositories: { id: string; url: string | null }[]
    acceptedT3Executions: {
      executionId: string
      organizationId: string
      threadRef: string
      runRef: string | null
      environmentUrl: string | null
    }[]
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (
    !token ||
    !(await repository.findMachineCredential(
      tenant.data.id,
      machineId,
      hash(token)
    ))
  )
    return { data: null, error: getError('projects/forbidden') }
  const now = nowUnixSeconds()
  if (
    (body.sampledAt ?? now) > now + 60 ||
    (body.snapshot?.sampledAt ?? now) > now + 60 ||
    (body.inventories?.refreshedAt ?? now) > now + 60
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Machine sample time is in the future.',
      }),
    }
  const machines = await repository.listMachines(tenant.data.id)
  const machine = machines.find((row) => row.id === machineId)
  if (
    !machine ||
    (body.facts && body.facts.osFingerprint !== machine.osFingerprint)
  )
    return { data: null, error: getError('projects/forbidden') }
  const row = await repository.recordMachineHeartbeat(
    tenant.data.id,
    machineId,
    body,
    BigInt(now)
  )
  if (!row) return { data: null, error: getError('projects/invalid-request') }
  const [repositories, acceptedT3Bindings] = await Promise.all([
    deliveryRepository.listRepositories(tenant.data.id),
    repository.listAcceptedT3Bindings(tenant.data.id, row.id),
  ])
  const acceptedT3Executions = acceptedT3Bindings.flatMap((binding) => {
    if (!binding.threadRef) return []
    const meta =
      binding.metadata &&
      typeof binding.metadata === 'object' &&
      !Array.isArray(binding.metadata)
        ? (binding.metadata as Record<string, unknown>)
        : null
    if (meta?.t3Stopped === true) return []
    const environmentUrl =
      typeof meta?.environmentUrl === 'string' && meta.environmentUrl.length > 0
        ? meta.environmentUrl
        : null
    if (
      binding.provider !== 't3' &&
      binding.harness !== 't3' &&
      environmentUrl === null
    )
      return []
    return [
      {
        executionId: binding.executionId,
        organizationId: tenant.data.id,
        threadRef: binding.threadRef,
        runRef: binding.runRef ?? null,
        environmentUrl,
      },
    ]
  })
  return {
    data: {
      draining: row.draining,
      repositories: repositories.map(({ id, url }) => ({ id, url })),
      acceptedT3Executions,
    },
    error: null,
  }
}

export async function fleetStatus(
  organizationId: string,
  machine?: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<FleetStatus>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const [rows, routes, bindings] = await Promise.all([
    repository.listMachines(tenant.data.id),
    listRouteHealth(organizationId, { active: true }, now),
    repository.listActiveBindings(tenant.data.id),
  ])
  if (routes.error) return routes
  const exact = rows.find((row) => row.id === machine)
  const selected = machine
    ? exact
      ? [exact]
      : rows.filter((row) => row.label === machine)
    : rows
  if (machine && selected.length !== 1)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Machine not found or label is ambiguous. Use the machine ID.',
      }),
    }
  const named = selected.flatMap(
    (row) =>
      z
        .array(observedProcessSchema)
        .safeParse(row.observedProcesses ?? [])
        .data?.flatMap((process) => process.executionId ?? []) ?? []
  )
  const executions = new Map(
    (named.length
      ? await repository.listExecutionsByIds(tenant.data.id, [
          ...new Set(named),
        ])
      : []
    ).map((execution) => [execution.id, execution])
  )
  return {
    data: {
      object: 'fleet',
      machines: selected.map((row) =>
        serializeMachine(
          row,
          now,
          !!machine,
          machineAgents(row, bindings, executions)
        )
      ),
      suspendedRoutes: routes.data.filter(
        (route) => route.status === 'suspended'
      ),
    },
    error: null,
  }
}

export async function drainMachine(
  organizationId: string,
  machine: string,
  draining: boolean
): Promise<ServiceResult<Machine>> {
  const fleet = await fleetStatus(organizationId, machine)
  if (fleet.error) return fleet
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = nowUnixSeconds()
  const row = await repository.setMachineDraining(
    tenant.data.id,
    fleet.data.machines[0]!.id,
    draining,
    BigInt(now)
  )
  return { data: serializeMachine(row, now), error: null }
}

export async function revokeMachine(
  organizationId: string,
  machineId: string
): Promise<ServiceResult<{ revoked: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const result = await repository.revokeMachine(
    tenant.data.id,
    machineId,
    BigInt(nowUnixSeconds())
  )
  return { data: { revoked: result.count > 0 }, error: null }
}
