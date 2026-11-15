import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  machineFactsSchema,
  machineInventoriesSchema,
  machineSnapshotSchema,
  observedProcessSchema,
  type EnrollMachine,
  type FleetAccount,
  type FleetAgent,
  type FleetStatus,
  type Machine,
  type MachineEnrollment,
  type MachineHeartbeat,
  type OperationLock,
} from '@876/projects/contracts'
import { z } from 'zod'
import { getError } from '../../http/errors.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as locksRepository from './delivery.locks-repository.js'
import { serializeOperationLock } from './delivery.locks-service.js'
import * as repository from './delivery.machine-repository.js'
import * as deliveryRepository from './delivery.repository.js'
import { listRouteHealth } from './delivery.route-health-service.js'

const MACHINE_ONLINE_TTL_SECONDS = 180

export function isMachineOnline(row: MachineRow, now = nowUnixSeconds()): boolean {
  return row.sampledAt !== null && now - Number(row.sampledAt) <= MACHINE_ONLINE_TTL_SECONDS
}

export function selectMatchingMachines(
  rows: MachineRow[],
  machine: string
): MachineRow[] {
  const exact = rows.find((row) => row.id === machine)
  if (exact) return [exact]
  return rows.filter((row) => row.label === machine)
}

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
    })
  }
  return agents
}

export function serializeMachine(
  row: MachineRow,
  now: number,
  detail = false,
  agents: FleetAgent[] = [],
  locks: OperationLock[] = []
): Machine {
  const snapshot = machineSnapshotSchema.safeParse(row.snapshot)
  const parsedSnapshot = snapshot.success ? snapshot.data : null
  return {
    object: 'machine',
    id: row.id,
    label: row.label,
    role: row.role,
    draining: row.draining,
    online: isMachineOnline(row, now),
    sampledAt: row.sampledAt === null ? null : Number(row.sampledAt),
    lastHeartbeatAt:
      row.lastHeartbeatAt === null ? null : Number(row.lastHeartbeatAt),
    snapshot: parsedSnapshot,
    learnedLimits: parsedSnapshot?.heavy?.learnedLimits ?? [],
    agents,
    locks,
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
  const repositories = await deliveryRepository.listRepositories(tenant.data.id)
  return {
    data: {
      draining: row.draining,
      repositories: repositories.map(({ id, url }) => ({ id, url })),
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
  const [rows, routes, bindings, limits, locks] = await Promise.all([
    repository.listMachines(tenant.data.id),
    listRouteHealth(organizationId, { active: true }, now),
    repository.listActiveBindings(tenant.data.id),
    repository.listLimitSnapshots(tenant.data.id),
    locksRepository.list(tenant.data.id),
  ])
  if (routes.error) return routes
  const selected = machine ? selectMatchingMachines(rows, machine) : rows
  if (machine && selected.length !== 1)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Machine not found or label is ambiguous. Use the machine ID.',
      }),
    }
  const locksByMachine = new Map<string, OperationLock[]>()
  for (const lock of locks) {
    if (lock.expiresAt <= BigInt(now)) continue
    const list = locksByMachine.get(lock.machineId)
    const serialized = serializeOperationLock(lock)
    if (list) list.push(serialized)
    else locksByMachine.set(lock.machineId, [serialized])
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
          machineAgents(row, bindings, executions),
          locksByMachine.get(row.id) ?? []
        )
      ),
      suspendedRoutes: routes.data.filter(
        (route) => route.status === 'suspended'
      ),
      accounts: limits.map((limit) => ({
        harness: limit.harnessKey,
        account: limit.accountRef,
        bucket: limit.bucket,
        windowKind: limit.windowKind,
        windowMinutes: limit.windowMinutes,
        scopeModel: limit.scopeModel,
        state: limit.state as FleetAccount['state'],
        provenance: limit.provenance as FleetAccount['provenance'],
        usedPercent: limit.usedPercent,
        resetsAt: nullableFromDbUnixSeconds(limit.resetsAt),
        observedAt: fromDbUnixSeconds(limit.observedAt),
      })),
    },
    error: null,
  }
}

export async function resolveAvailableTargetMachine(
  tenantId: string,
  target: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<MachineRow>> {
  const rows = await repository.listMachines(tenantId)
  const matches = selectMatchingMachines(rows, target)
  if (matches.length === 0)
    return { data: null, error: getError('projects/machine-not-found') }
  if (matches.length > 1)
    return { data: null, error: getError('projects/machine-ambiguous') }
  const machine = matches[0]!
  if (!isMachineOnline(machine, now))
    return { data: null, error: getError('projects/machine-offline') }
  if (machine.draining)
    return { data: null, error: getError('projects/machine-draining') }
  if (!(await repository.hasActiveMachineEnrollment(tenantId, machine.id)))
    return {
      data: null,
      error: getError('projects/machine-offline', {
        description: 'Target machine credential has been revoked.',
      }),
    }
  return { data: machine, error: null }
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
