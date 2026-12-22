import { createHash, randomBytes } from 'node:crypto'
import { uuidv7Hex } from '@876/projects/shared/core/lib/id/index'
import {
  cleanupReportSchema,
  fleetAccountReadiness,
  fleetReadyNow,
  machineFactsSchema,
  harnessInstallationSchema,
  machineHeavyStatsSchema,
  machineInventoriesSchema,
  machineSnapshotSchema,
  t3LinkedEnvironmentSchema,
  observedProcessSchema,
  PROTECTED_PROCESS_RULES,
  stopCandidateSchema,
  type CleanupReport,
  type EnrollMachine,
  type FleetAgent,
  type FleetStatus,
  type Machine,
  type MachineCommand,
  type MachineCommandRequest,
  type CollectionLease,
  type CollectionLeaseRequest,
  type MachineEnrollment,
  type MachineHeartbeat,
  type MachineOpenSession,
  type OperationLock,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { listOpenOnMachine } from '../agent-sessions/agent-session.repository.js'
import { z } from 'zod'
import { getError } from '../../http/errors.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  ensureTenantAccountRefSalt,
  resolveEnabledTenant,
  type ServiceResult,
} from './delivery.service.js'
import { loadAccountPlansByIds } from './delivery.account-plan.js'
import * as accountsRepository from './delivery.accounts-repository.js'
import * as locksRepository from './delivery.locks-repository.js'
import { serializeOperationLock } from './delivery.locks-service.js'
import * as repository from './delivery.machine-repository.js'
import * as deliveryRepository from './delivery.repository.js'
import {
  buildFleetAccounts,
  toUsageLimitReading,
} from './delivery.quota-windows.js'
import { listRouteHealth } from './delivery.route-health-service.js'
import {
  acquireCollectionLeases,
  readAccountTrends,
} from './delivery.usage-history.js'
import {
  canSee,
  hiddenAccountRefs,
  type FleetViewer,
} from './delivery.fleet-access.js'
import {
  canonicalizeMachines,
  latestTimestamp,
} from './delivery.machine-identity.js'

const MACHINE_ONLINE_TTL_SECONDS = 180

export function isMachineOnline(
  row: Pick<MachineRow, 'sampledAt' | 'lastHeartbeatAt'>,
  now = nowUnixSeconds()
): boolean {
  const freshAt = latestTimestamp(row.lastHeartbeatAt, row.sampledAt)
  return freshAt !== null && now - Number(freshAt) <= MACHINE_ONLINE_TTL_SECONDS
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
type ListedMachineRow = Awaited<
  ReturnType<typeof repository.listMachines>
>[number]
type MachineRow = Omit<ListedMachineRow, 'enrollments' | 'harnessInstallations'> & {
  enrollments?: ListedMachineRow['enrollments']
  harnessInstallations?: ListedMachineRow['harnessInstallations']
}
type BindingRow = Awaited<
  ReturnType<typeof repository.listActiveBindings>
>[number]

type AccountLookupEntry = { accountRef: string; label: string }
type AccountLookup = {
  byRef: Map<string, AccountLookupEntry>
  byInstance: Map<string, AccountLookupEntry>
}

const emptyAccountLookup: AccountLookup = {
  byRef: new Map(),
  byInstance: new Map(),
}

function resolveAgentAccount(
  lookup: AccountLookup,
  machineId: string,
  harness: string | null,
  rawAccount: string | null
): { accountRef: string | null; accountLabel: string | null } {
  if (!rawAccount) return { accountRef: null, accountLabel: null }
  const match =
    lookup.byInstance.get(`${machineId}\0${harness ?? ''}\0${rawAccount}`) ??
    lookup.byRef.get(rawAccount)
  return match
    ? { accountRef: match.accountRef, accountLabel: match.label }
    : { accountRef: rawAccount, accountLabel: null }
}

/** A binding silent this long, with no process on the machine, is stuck. */
export const AGENT_SILENCE_SECONDS = 15 * 60

type ExecutionLookup = Map<
  string,
  {
    runId: string
    finishedAt: bigint | null
    sessionTitle?: string | null
    sessionActivityTitle?: string | null
  }
>

const sessionTitleOf = (execution: {
  sessionTitle?: string | null
  sessionActivityTitle?: string | null
}) =>
  execution.sessionTitle?.trim() ||
  execution.sessionActivityTitle?.trim() ||
  null

export type MachineAgentSections = {
  /** Agents with a live heartbeat or a process seen on the machine. */
  agents: FleetAgent[]
  /** Bindings marked running that are silent and have no process, one row per Run. */
  stuckAgents: FleetAgent[]
}

/**
 * Managed and reported agents come from bindings; the rest from the process
 * scan. A binding is live when it heartbeat in the last 15 minutes or the
 * machine still reports its process; otherwise it is stuck, and stuck rows of
 * one Run fold into one row with an attempt count.
 */
export function machineAgents(
  row: MachineRow,
  bindings: BindingRow[],
  executions: ExecutionLookup,
  accounts: AccountLookup = emptyAccountLookup,
  now = nowUnixSeconds()
): MachineAgentSections {
  const mine = bindings.filter((binding) => binding.machineId === row.id)
  const bound = new Set(mine.map((binding) => binding.executionId))
  const boundPids = new Set(mine.flatMap((binding) => binding.pid ?? []))
  const parsed = z
    .array(observedProcessSchema)
    .safeParse(row.observedProcesses ?? [])
  const processes = parsed.success ? parsed.data : []
  // A process list from a machine that stopped reporting proves nothing.
  const seen = isMachineOnline(row, now) ? processes : []
  const seenExecutions = new Set(
    seen.flatMap((process) => process.executionId ?? [])
  )
  const seenPids = new Set(seen.map((process) => process.pid))
  const cutoff = now - AGENT_SILENCE_SECONDS
  const live: FleetAgent[] = []
  const stuck: FleetAgent[] = []
  for (const binding of mine) {
    const lastSeen =
      nullableFromDbUnixSeconds(binding.heartbeatAt) ??
      nullableFromDbUnixSeconds(binding.runtimeUpdatedAt)
    const agent: FleetAgent = {
      provenance: binding.authority === 'projects' ? 'managed' : 'reported',
      harness: binding.harness,
      ...resolveAgentAccount(
        accounts,
        row.id,
        binding.harness,
        binding.account
      ),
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
      title: sessionTitleOf(binding.execution),
      lastSeenAt: lastSeen,
      ...(binding.provider === 't3' || binding.harness === 't3'
        ? { t3Thread: true }
        : {}),
      ...(binding.threadRef != null ? { threadRef: binding.threadRef } : {}),
      ...(binding.runRef != null ? { runRef: binding.runRef } : {}),
    }
    const processSeen =
      seenExecutions.has(binding.executionId) ||
      (binding.pid !== null && seenPids.has(binding.pid))
    const finished = binding.execution.finishedAt != null
    if (!finished && (processSeen || (lastSeen !== null && lastSeen > cutoff)))
      live.push(agent)
    else stuck.push(agent)
  }
  for (const process of processes) {
    if (
      (process.executionId && bound.has(process.executionId)) ||
      boundPids.has(process.pid)
    )
      continue
    const execution = process.executionId
      ? executions.get(process.executionId)
      : undefined
    live.push({
      provenance: 'observed',
      harness: process.harness,
      ...resolveAgentAccount(
        accounts,
        row.id,
        process.harness,
        process.account
      ),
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
      startedAt: process.startedAt ?? null,
      cwd: process.cwd,
      title: execution ? sessionTitleOf(execution) : null,
      ...(process.t3Thread !== undefined ? { t3Thread: process.t3Thread } : {}),
      ...(process.threadRef !== undefined
        ? { threadRef: process.threadRef }
        : {}),
      ...(process.runRef !== undefined ? { runRef: process.runRef } : {}),
    })
  }
  return { agents: live, stuckAgents: foldStuckByRun(stuck) }
}

/** One row per Run, the newest attempt first, with how many attempts it folds. */
export function foldStuckByRun(agents: FleetAgent[]): FleetAgent[] {
  const byRun = new Map<string, FleetAgent[]>()
  const loose: FleetAgent[] = []
  for (const agent of agents) {
    if (!agent.runId) {
      loose.push(agent)
      continue
    }
    const list = byRun.get(agent.runId) ?? []
    list.push(agent)
    byRun.set(agent.runId, list)
  }
  const folded = [...byRun.values()].map((list) => {
    const sorted = [...list].sort(
      (a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0)
    )
    const newest = sorted[0]!
    return list.length > 1
      ? {
          ...newest,
          attempts: list.length,
          executionIds: sorted.flatMap((agent) => agent.executionId ?? []),
        }
      : newest
  })
  return [...folded, ...loose].sort(
    (a, b) =>
      (b.lastSeenAt ?? b.startedAt ?? 0) - (a.lastSeenAt ?? a.startedAt ?? 0)
  )
}

export function serializeMachine(
  row: MachineRow,
  now: number,
  detail = false,
  agents: FleetAgent[] = [],
  locks: OperationLock[] = [],
  stuckAgents: FleetAgent[] = []
): Machine {
  const snapshot = machineSnapshotSchema.safeParse(row.snapshot)
  const parsedSnapshot = snapshot.success ? snapshot.data : null
  const report = cleanupReportSchema.safeParse(row.cleanupReport).data ?? null
  const t3LinkedEnvironments = z
    .array(t3LinkedEnvironmentSchema)
    .safeParse(row.t3LinkedEnvironments)
  const inventories = row.harnessInstallations
  const facts = machineFactsSchema.safeParse(row.facts).data ?? null
  const observed = (inventories ?? []).flatMap((installation) => {
    const parsed = harnessInstallationSchema.safeParse({
      id: installation.id,
      harnessKey: installation.harnessKey,
      binary: installation.binary,
      path: installation.binaryPath,
      version: installation.version,
      mcpState: installation.mcpState ?? 'unknown',
      hooksState: installation.hooksState ?? 'unknown',
      checkResult: installation.checkResult,
      source: installation.source,
      lastSeenAt: Number(installation.lastSeenAt),
    })
    return parsed.success ? [parsed.data] : []
  })
  const finite = (value: bigint | null | undefined) =>
    value == null || value > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(value)
  return {
    object: 'machine',
    id: row.id,
    label: row.label,
    role: row.role,
    ownerUserId: row.ownerUserId,
    visibility: row.visibility === 'organization' ? 'organization' : 'private',
    draining: row.draining,
    online: isMachineOnline(row, now),
    sampledAt: row.sampledAt === null ? null : Number(row.sampledAt),
    lastHeartbeatAt:
      row.lastHeartbeatAt === null ? null : Number(row.lastHeartbeatAt),
    snapshot: parsedSnapshot,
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
    learnedLimits: parsedSnapshot?.heavy?.learnedLimits ?? [],
    agents,
    stuckAgents,
    locks,
    stopCandidates:
      z.array(stopCandidateSchema).safeParse(row.stopCandidates ?? []).data ??
      [],
    heavyStats: machineHeavyStatsSchema.safeParse(row.heavyStats).data ?? null,
    cleanup: report && {
      trigger: report.trigger,
      finishedAt: report.finishedAt,
      actions: report.actions.length,
      proposals: report.proposals.length,
      diskUsedPercent: report.disk?.usedPercent ?? null,
      diskAlert: report.disk?.alert ?? false,
    },
    facts: facts && row.harnessInventoryAt != null && inventories ? {
      ...facts,
      installedToolsSampledAt: Number(row.harnessInventoryAt),
      installedTools: observed.map(({ harnessKey, binary, path, version, mcpState, hooksState, checkResult }) =>
        ({ harnessKey, binary, path, version, mcpState, hooksState, checkResult })),
    } : facts,
    system: {
      os: row.operatingSystem ?? null, osVersion: row.operatingSystemVersion ?? null,
      arch: row.architecture ?? null, kernel: row.kernelRelease ?? null,
      cpuModel: row.cpuModel ?? null, cpuCount: row.cpuCount ?? null,
      totalMemoryBytes: finite(row.memoryBytes), diskTotalBytes: finite(row.diskTotalBytes),
      diskFreeBytes: finite(row.diskAvailableBytes),
    },
    ...(inventories ? { harnessInstallations: observed } : {}),
    ...(detail
      ? {
          cleanupReport: report,
          inventories:
            machineInventoriesSchema.strip().safeParse(row.inventories).data ??
            null,
        }
      : {}),
  }
}

export async function enrollMachine(
  organizationId: string,
  enrollment: EnrollMachine,
  presented: string | null,
  ownerUserId: string | null = null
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
    credentialId: uuidv7Hex(),
    ownerUserId,
    now: BigInt(nowUnixSeconds()),
  })
  if (result !== 'enrolled')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message:
          result === 'fingerprint-conflict'
            ? 'Machine ID belongs to a different OS fingerprint. The ~/.876 directory may have been copied; enroll this machine with its own machine-id.'
            : result === 'retired'
              ? 'Machine has been retired.'
              : 'Existing machine credential is missing, invalid or revoked.',
      }),
    }
  const accountRefSalt = await ensureTenantAccountRefSalt(tenant.data.id)
  return {
    data: { machineId: enrollment.machineId, credential, accountRefSalt },
    error: null,
  }
}

/** Open sessions bound to the calling machine; same credential check as the heartbeat. */
export async function machineOpenSessions(
  organizationId: string,
  machineId: string,
  token: string | null
): Promise<ServiceResult<MachineOpenSession[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const credential = token
    ? await repository.findMachineCredential(
        tenant.data.id,
        machineId,
        hash(token)
      )
    : null
  if (!credential) return { data: null, error: getError('projects/forbidden') }
  const rows = await listOpenOnMachine(tenant.data.id, machineId)
  const iso = (value: bigint | null | undefined) =>
    value == null ? null : new Date(Number(value) * 1000).toISOString()
  return {
    data: rows.flatMap((row) => {
      const binding = row.runtimeBinding
      if (!binding) return []
      const metadata =
        binding.metadata &&
        typeof binding.metadata === 'object' &&
        !Array.isArray(binding.metadata)
          ? (binding.metadata as Record<string, unknown>)
          : null
      return [
        {
          id: row.id,
          parentId: row.parentExecutionId,
          briefId: row.briefId,
          nativeRef: row.nativeRef,
          provider: binding.provider,
          authority: binding.authority,
          status: binding.runtimeStatus,
          pid: binding.pid,
          pidStartTime:
            binding.pidStartTime ??
            (typeof metadata?.pidStartTime === 'string'
              ? metadata.pidStartTime
              : null),
          startedAt: iso(row.startedAt),
          heartbeatAt: iso(binding.heartbeatAt),
          updatedAt: iso(binding.runtimeUpdatedAt),
        },
      ]
    }),
    error: null,
  }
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
    commands: MachineCommand[]
    acceptedT3Executions: {
      executionId: string
      organizationId: string
      threadRef: string
      runRef: string | null
      environmentUrl: string | null
    }[]
    claimsVersion?: string
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const credential = token
    ? await repository.findMachineCredential(
        tenant.data.id,
        machineId,
        hash(token)
      )
    : null
  if (!credential) return { data: null, error: getError('projects/forbidden') }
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
  if (body.facts && body.facts.osFingerprint !== credential.osFingerprint)
    return { data: null, error: getError('projects/forbidden') }
  const row = await repository.recordMachineHeartbeat(
    tenant.data.id,
    machineId,
    body,
    BigInt(now)
  )
  if (!row) return { data: null, error: getError('projects/invalid-request') }
  // Uncommitted work is a claim: the machine's full set replaces what it reported before.
  if (body.checkouts)
    await repository.recordCheckouts(
      tenant.data.id,
      machineId,
      body.checkouts,
      BigInt(now)
    )
  const claimsVersion = await repository.readClaimsVersion(tenant.data.id)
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
  const commands = await repository.takePendingCommands(
    tenant.data.id,
    machineId,
    BigInt(now)
  )
  return {
    data: {
      draining: row.draining,
      repositories: repositories.map(({ id, url }) => ({ id, url })),
      commands: commands.map(serializeCommand),
      acceptedT3Executions,
      ...(claimsVersion ? { claimsVersion } : {}),
    },
    error: null,
  }
}

export async function fleetStatus(
  organizationId: string,
  machine?: string,
  now = nowUnixSeconds(),
  viewer?: FleetViewer,
  options: { includeDisabled?: boolean } = {}
): Promise<ServiceResult<FleetStatus>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const [allRows, routes, allBindings, allLimits, allLocks, allAccounts] =
    await Promise.all([
      repository.listMachines(tenant.data.id),
      listRouteHealth(organizationId, { active: true }, now),
      repository.listActiveBindings(tenant.data.id),
      repository.listLimitSnapshots(tenant.data.id),
      locksRepository.list(tenant.data.id),
      accountsRepository.listAccounts(tenant.data.id),
    ])
  if (routes.error) return routes
  // Private machines, accounts and their usage never leave the service for other users.
  const visibleRows = allRows.filter((row) => canSee(viewer, row))
  const { machines: rows, aliasToCanonical } = canonicalizeMachines(
    visibleRows,
    { isOnline: (row) => isMachineOnline(row, now) }
  )
  const visibleMachineIds = new Set(visibleRows.map((row) => row.id))
  const canonicalIdOf = (id: string) => aliasToCanonical.get(id) ?? id
  const hiddenRefs = hiddenAccountRefs(viewer, allAccounts, [
    ...allLimits,
    ...routes.data.flatMap((route) =>
      route.accountRef ? [{ accountRef: route.accountRef }] : []
    ),
  ])
  const accounts = allAccounts
    .filter(
      (account) =>
        canSee(viewer, account) && !hiddenRefs.has(account.accountRef)
    )
    .map((account) => ({
      ...account,
      instances: account.instances.map((instance) => ({
        ...instance,
        machineId: canonicalIdOf(instance.machineId),
      })),
    }))
  // A reading names its machine only while the viewer can see that machine.
  const limits = allLimits
    .filter((row) => !hiddenRefs.has(row.accountRef))
    .map((row) => ({
      ...row,
      observedOnMachineId:
        row.observedOnMachineId && visibleMachineIds.has(row.observedOnMachineId)
          ? canonicalIdOf(row.observedOnMachineId)
          : null,
    }))
  const bindings = allBindings
    .filter(
      (binding) =>
        binding.machineId !== null && visibleMachineIds.has(binding.machineId)
    )
    .map((binding) => ({
      ...binding,
      machineId: canonicalIdOf(binding.machineId!),
    }))
  const locks = allLocks
    .filter((lock) => visibleMachineIds.has(lock.machineId))
    .map((lock) => ({ ...lock, machineId: canonicalIdOf(lock.machineId) }))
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
  const suspendedRoutes = routes.data.filter(
    (route) =>
      route.status === 'suspended' &&
      (!route.accountRef ||
        route.accountRef === '*' ||
        !hiddenRefs.has(route.accountRef))
  )
  const clearedWindows = limits
    .filter((row) => row.cleared)
    .map((row) => toUsageLimitReading(row, now))
  const planIds = accounts
    .map((account) => account.planId)
    .filter((id): id is string => Boolean(id))
  const plansById = await loadAccountPlansByIds(tenant.data.id, planIds)
  const accountRows = buildFleetAccounts({
    accounts,
    snapshots: limits,
    suspendedRoutes,
    plansById,
    includeDisabled: options.includeDisabled,
    now,
  })
  // Every reference of an account, its own full one for each.
  const accountRefs = new Map(
    accountRows.flatMap((account) =>
      [account.accountRef, ...(account.aliasRefs ?? [])].map(
        (ref) => [ref, account.accountRef] as const
      )
    )
  )
  const accountRefOf = (ref: string) => accountRefs.get(ref) ?? ref
  const trends = await readAccountTrends(
    tenant.data.id,
    [
      ...new Set([
        ...accounts.map((account) => account.accountRef),
        ...accountRefs.keys(),
      ]),
    ],
    now,
    accountRefOf
  )
  const fleetAccounts = accountRows.map((account) => {
    const trend = trends.get(account.accountRef)
    return {
      ...account,
      history: trend?.history ?? [],
      collector: trend?.collector && visibleMachineIds.has(trend.collector.machineId)
        ? trend.collector
        : null,
      readiness: fleetAccountReadiness(account, suspendedRoutes, now),
    }
  })
  const accountLookup: AccountLookup = {
    byRef: new Map(),
    byInstance: new Map(),
  }
  for (const account of accounts) {
    const entry = {
      accountRef: accountRefOf(account.accountRef),
      label: account.label,
    }
    accountLookup.byRef.set(account.accountRef, entry)
    for (const instance of account.instances) {
      accountLookup.byInstance.set(
        `${canonicalIdOf(instance.machineId)}\0${instance.harnessKey}\0${instance.configLocation}`,
        entry
      )
    }
  }
  return {
    data: {
      object: 'fleet',
      protectedRules: [...PROTECTED_PROCESS_RULES],
      machines: selected.map((row) => {
        const sections = machineAgents(
          row,
          bindings,
          executions,
          accountLookup,
          now
        )
        return serializeMachine(
          row,
          now,
          !!machine,
          sections.agents,
          locksByMachine.get(row.id) ?? [],
          sections.stuckAgents
        )
      }),
      suspendedRoutes,
      ...(clearedWindows.length ? { clearedWindows } : {}),
      accounts: fleetAccounts,
      readyNow: fleetReadyNow(
        { accounts: fleetAccounts, suspendedRoutes },
        now
      ),
    },
    error: null,
  }
}

export async function resolveAvailableTargetMachine(
  tenantId: string,
  target: string,
  now = nowUnixSeconds()
): Promise<ServiceResult<MachineRow>> {
  const { machines: rows } = canonicalizeMachines(
    await repository.listMachines(tenantId),
    { isOnline: (row) => isMachineOnline(row, now) }
  )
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

/**
 * Marks one machine's stuck agent bindings lost, the same write the orphan
 * sweep makes. Only bindings the fleet shows as stuck are touched, and the
 * write re-checks that each is still silent.
 */
export async function endStuckAgents(
  organizationId: string,
  machine: string,
  viewer?: FleetViewer,
  now = nowUnixSeconds()
): Promise<ServiceResult<{ ended: number }>> {
  const fleet = await fleetStatus(organizationId, machine, now, viewer)
  if (fleet.error) return fleet
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const executionIds = (fleet.data.machines[0]?.stuckAgents ?? []).flatMap(
    (agent) =>
      agent.executionIds ?? (agent.executionId ? [agent.executionId] : [])
  )
  if (executionIds.length === 0) return { data: { ended: 0 }, error: null }
  const ended = await repository.markBindingsLost(
    tenant.data.id,
    [...new Set(executionIds)],
    BigInt(now - AGENT_SILENCE_SECONDS),
    BigInt(now),
    'Marked ended from Fleet: no heartbeat for 15 minutes and no process on the machine.'
  )
  return { data: { ended }, error: null }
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

export async function retireMachine(
  organizationId: string,
  machine: string
): Promise<ServiceResult<{ retired: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const result = await repository.retireMachine(tenant.data.id, machine, BigInt(nowUnixSeconds()))
  if (result === 'not-found')
    return { data: null, error: getError('projects/machine-not-found') }
  if (result === 'ambiguous')
    return { data: null, error: getError('projects/machine-ambiguous') }
  return { data: { retired: true }, error: null }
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

type CommandRow = Awaited<ReturnType<typeof repository.createMachineCommand>>
function serializeCommand(row: CommandRow): MachineCommand {
  return {
    id: row.id,
    kind: row.kind === 'stop' ? 'stop' : 'cleanup',
    runId: row.runId,
    pid: row.pid,
    startTime: row.startTime,
    requestedBy: row.requestedBy,
    requestedAt: Number(row.requestedAt),
  }
}

/**
 * Queues a cleanup or stop for one machine (by ID or unique label). The daemon
 * receives it with its next heartbeat and rechecks the safe-to-stop rule
 * itself; the requester is recorded on the command.
 */
export async function requestMachineCommand(
  organizationId: string,
  machine: string,
  request: MachineCommandRequest,
  requestedBy: string
): Promise<ServiceResult<MachineCommand>> {
  const fleet = await fleetStatus(organizationId, machine)
  if (fleet.error) return fleet
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const row = await repository.createMachineCommand({
    id: uuidv7Hex(),
    tenantId: tenant.data.id,
    machineId: fleet.data.machines[0]!.id,
    kind: request.kind,
    runId: request.kind === 'cleanup' ? (request.runId ?? null) : null,
    pid: request.kind === 'stop' ? request.pid : null,
    startTime: request.kind === 'stop' ? request.startTime : null,
    requestedBy,
    requestedAt: BigInt(nowUnixSeconds()),
  })
  return { data: serializeCommand(row), error: null }
}

/** Queues a cleanup pass for the Run on every machine that hosted its Executions. */
export async function requestRunCleanup(
  organizationId: string,
  runId: string,
  requestedBy: string
): Promise<ServiceResult<{ data: MachineCommand[] }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (!(await deliveryRepository.retrieveRun(tenant.data.id, runId)))
    return { data: null, error: getError('projects/run-not-found') }
  const machineIds = await repository.listRunMachineIds(tenant.data.id, runId)
  const now = BigInt(nowUnixSeconds())
  const rows = []
  for (const machineId of machineIds)
    rows.push(
      await repository.createMachineCommand({
        id: uuidv7Hex(),
        tenantId: tenant.data.id,
        machineId,
        kind: 'cleanup',
        runId,
        pid: null,
        startTime: null,
        requestedBy,
        requestedAt: now,
      })
    )
  return { data: { data: rows.map(serializeCommand) }, error: null }
}

/** Stores a machine's cleanup report (machine credential) and completes its command. */
export async function recordCleanupReport(
  organizationId: string,
  machineId: string,
  token: string | null,
  report: CleanupReport
): Promise<ServiceResult<{ recorded: boolean }>> {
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
  const recorded = await repository.recordCleanupReport(
    tenant.data.id,
    machineId,
    report as unknown as Prisma.InputJsonObject,
    report.commandId,
    BigInt(nowUnixSeconds())
  )
  return { data: { recorded }, error: null }
}

/** Grants the machine the accounts no other machine is reading; the caller reads only those. */
export async function collectionLease(
  organizationId: string,
  machineId: string,
  token: string | null,
  request: CollectionLeaseRequest
): Promise<ServiceResult<CollectionLease>> {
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
  return {
    data: await acquireCollectionLeases(
      tenant.data.id,
      machineId,
      request.accountRefs,
      BigInt(nowUnixSeconds())
    ),
    error: null,
  }
}
