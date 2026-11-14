import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  machineFactsSchema,
  machineInventoriesSchema,
  machineSnapshotSchema,
  type EnrollMachine,
  type FleetStatus,
  type Machine,
  type MachineEnrollment,
  type MachineHeartbeat,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as repository from './delivery.machine-repository.js'
import * as deliveryRepository from './delivery.repository.js'
import { listRouteHealth } from './delivery.route-health-service.js'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
type MachineRow = Awaited<ReturnType<typeof repository.listMachines>>[number]

export function serializeMachine(
  row: MachineRow,
  now: number,
  detail = false
): Machine {
  const snapshot = machineSnapshotSchema.safeParse(row.snapshot)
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
    learnedLimits: [],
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
  const [rows, routes] = await Promise.all([
    repository.listMachines(tenant.data.id),
    listRouteHealth(organizationId, { active: true }, now),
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
  return {
    data: {
      object: 'fleet',
      machines: selected.map((row) => serializeMachine(row, now, !!machine)),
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
