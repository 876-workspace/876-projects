import type { ExecutionBoard, FleetStatus, Machine } from '@876/projects'
import type {
  LaunchAdmission,
  LaunchAdmissionNumbers,
  SuggestedMachine,
} from '@876/projects/agent-daemon'

import { localReasonCode } from './engine.js'
import {
  capacityWarnings,
  DEFAULT_MIN_MEMORY_MB,
  heavyConcurrencyLimit,
} from './queue.js'

const HOLDING_STATES = new Set([
  'reserved',
  'starting',
  'running',
  'recovering',
])
const WAITING_STATES = new Set(['requested', 'queued', 'blocked'])

function stripTrailingSlashes(value: string): string {
  const trimmed = value.trim()
  if (trimmed === '/') return '/'
  return trimmed.replace(/\/+$/, '')
}

export function estimateMachineMaxWorkers(machine: Machine): number | null {
  const facts = machine.facts
  if (!facts?.cpuCount) return null
  return heavyConcurrencyLimit(facts.cpuCount)
}

export type MachineCapacityEvaluation = {
  availableMb: number | null
  workers: number
  maxWorkers: number | null
  pressure: number | null
  queuedCount: number
  orchestratorQueued: number
}

export function evaluateMachineCapacity(
  machine: Machine,
  board: ExecutionBoard | null,
  parentExecutionId?: string | null
): MachineCapacityEvaluation {
  const availableMb =
    machine.snapshot?.availableMemoryBytes != null
      ? Math.floor(machine.snapshot.availableMemoryBytes / 1024 / 1024)
      : null
  const boardMachine = board?.machines.find(
    (entry) => entry.machineId === machine.id || entry.label === machine.label
  )
  const requests = boardMachine?.requests ?? []
  const holding = requests.filter((req) => HOLDING_STATES.has(req.state))
  const waiting = requests.filter((req) => WAITING_STATES.has(req.state))
  const managedRunning = machine.agents.filter(
    (agent) =>
      agent.provenance === 'managed' &&
      (agent.state === 'running' ||
        agent.state === 'starting' ||
        agent.state === 'connected')
  ).length
  const workers = boardMachine
    ? Math.max(holding.length, managedRunning)
    : managedRunning
  const maxWorkers = estimateMachineMaxWorkers(machine)
  const pressure = machine.snapshot?.memoryPressure ?? null
  const queuedCount = boardMachine
    ? waiting.length
    : (machine.snapshot?.queuedCount ?? 0)
  const orchestratorQueued = parentExecutionId
    ? waiting.filter((req) => req.orchestratorId === parentExecutionId).length
    : 0
  return {
    availableMb,
    workers,
    maxWorkers,
    pressure,
    queuedCount,
    orchestratorQueued,
  }
}

export function evaluateMachineAdmission(
  machine: Machine,
  board: ExecutionBoard | null,
  options: {
    requiredMb?: number
    parentExecutionId?: string | null
    after?: readonly string[]
  } = {}
): LaunchAdmission {
  const requiredMb = options.requiredMb ?? DEFAULT_MIN_MEMORY_MB
  const cap = evaluateMachineCapacity(machine, board, options.parentExecutionId)
  const numbers: LaunchAdmissionNumbers = {
    availableMb: cap.availableMb,
    requiredMb,
    workers: cap.workers,
    maxWorkers: cap.maxWorkers,
    pressure: cap.pressure,
    queuedCount: cap.queuedCount,
    ...(options.parentExecutionId
      ? { orchestratorQueued: cap.orchestratorQueued }
      : {}),
  }
  const base = {
    machineId: machine.id,
    machineLabel: machine.label,
    numbers,
  }
  if (!machine.online) {
    return {
      ...base,
      decision: 'rejected',
      reasonCode: 'MACHINE_OFFLINE',
      reason: `Machine ${machine.label} (${machine.id}) is offline.`,
    }
  }
  if (machine.draining) {
    return {
      ...base,
      decision: 'rejected',
      reasonCode: 'MACHINE_DRAINING',
      reason: `Machine ${machine.label} (${machine.id}) is draining.`,
    }
  }
  const queuePosition = cap.queuedCount + 1
  if (options.after?.length) {
    return {
      ...base,
      decision: 'queued',
      reasonCode: 'DEPENDENCY_PENDING',
      reason: `waiting for ${options.after.join(', ')}`,
      queuePosition,
    }
  }
  const warnings = capacityWarnings({
    workers: cap.workers,
    maxWorkers: cap.maxWorkers,
    orchestratorQueued: options.parentExecutionId ? cap.orchestratorQueued : 0,
    machineLabel: machine.label,
  })
  return {
    ...base,
    decision: 'admitted',
    reasonCode: null,
    reason: null,
    ...(warnings.length ? { warnings } : {}),
  }
}

export function suggestMachinesWithRoom(
  fleet: FleetStatus | null,
  board: ExecutionBoard | null,
  options: {
    excludeMachineId?: string | null
    excludeMachineLabel?: string | null
    parentExecutionId?: string | null
  } = {}
): SuggestedMachine[] {
  if (!fleet) return []
  const candidates: SuggestedMachine[] = []
  for (const machine of fleet.machines) {
    if (!machine.online || machine.draining) continue
    if (options.excludeMachineId && machine.id === options.excludeMachineId)
      continue
    if (
      options.excludeMachineLabel &&
      machine.label === options.excludeMachineLabel
    )
      continue
    const cap = evaluateMachineCapacity(
      machine,
      board,
      options.parentExecutionId
    )
    candidates.push({
      machineId: machine.id,
      label: machine.label,
      availableMb: cap.availableMb,
      workers: cap.workers,
      maxWorkers: cap.maxWorkers,
      pressure: cap.pressure,
    })
  }
  return candidates.sort(
    (a, b) =>
      a.workers - b.workers ||
      (b.availableMb ?? -1) - (a.availableMb ?? -1) ||
      a.label.localeCompare(b.label)
  )
}

export function pathMatchesMachine(
  targetCwd: string,
  machine: Machine
): boolean {
  const normalizedTarget = stripTrailingSlashes(targetCwd)
  if (!normalizedTarget) return false
  const matches = (candidate: string | null | undefined) => {
    if (!candidate) return false
    const normalized = stripTrailingSlashes(candidate)
    if (!normalized) return false
    return (
      normalizedTarget === normalized ||
      normalizedTarget.startsWith(`${normalized}/`)
    )
  }
  if (machine.inventories?.checkouts.some((checkout) => matches(checkout.path)))
    return true
  if (machine.agents.some((agent) => matches(agent.cwd))) return true
  return false
}

export type ResolvedDelegateTarget = {
  id: string | null
  label: string
  local: boolean
  machine: Machine | null
  autoPlacedReason?: string
}

export async function resolveDelegateTargetMachine(input: {
  requestedMachine?: string
  cwd: string
  localCwdExists: boolean
  localMachineId: string | null
  localMachineLabel: string
  fleet: FleetStatus | null
  /** Why the fleet read failed, shown when a target machine cannot be resolved. */
  fleetUnavailableReason?: string | null
  board: ExecutionBoard | null
  requiredMb?: number
  parentExecutionId?: string | null
  fetchMachineDetail?: (machineId: string) => Promise<Machine | null>
}): Promise<
  | { ok: true; target: ResolvedDelegateTarget }
  | { ok: false; code: string; error: string }
> {
  const isLocalMachine = (machine: Machine): boolean =>
    (input.localMachineId !== null && machine.id === input.localMachineId) ||
    (input.localMachineId === null && machine.label === input.localMachineLabel)

  if (input.requestedMachine) {
    if (!input.fleet) {
      return {
        ok: false,
        code: 'projects/fleet-unavailable',
        error: `Cannot resolve target machine "${input.requestedMachine}": fleet status is unavailable${input.fleetUnavailableReason ? ` (${input.fleetUnavailableReason})` : ''}.`,
      }
    }
    const exactId = input.fleet.machines.find(
      (machine) => machine.id === input.requestedMachine
    )
    const matches = exactId
      ? [exactId]
      : input.fleet.machines.filter(
          (machine) => machine.label === input.requestedMachine
        )
    if (matches.length === 0) {
      const enrolled =
        input.fleet.machines.map((m) => `${m.label} (${m.id})`).join(', ') ||
        'none'
      return {
        ok: false,
        code: 'projects/machine-not-found',
        error: `Unknown target machine "${input.requestedMachine}". Enrolled machines: ${enrolled}.`,
      }
    }
    if (matches.length > 1) {
      return {
        ok: false,
        code: 'projects/machine-ambiguous',
        error: `Ambiguous machine label "${input.requestedMachine}". Pass an exact machine ID.`,
      }
    }
    const matched = matches[0]!
    const local = isLocalMachine(matched)
    if (!local && !matched.online) {
      return {
        ok: false,
        code: 'projects/machine-offline',
        error: `Target machine ${matched.label} (${matched.id}) is offline.`,
      }
    }
    if (!local && matched.draining) {
      return {
        ok: false,
        code: 'projects/machine-draining',
        error: `Target machine ${matched.label} (${matched.id}) is draining.`,
      }
    }
    return {
      ok: true,
      target: {
        id: matched.id,
        label: matched.label,
        local,
        machine: matched,
      },
    }
  }

  if (!input.localCwdExists && input.fleet) {
    const remoteOnline = input.fleet.machines.filter(
      (machine) =>
        machine.online && !machine.draining && !isLocalMachine(machine)
    )
    const matchedMachines: Machine[] = []
    for (const machine of remoteOnline) {
      if (pathMatchesMachine(input.cwd, machine)) {
        matchedMachines.push(machine)
        continue
      }
      if (!machine.inventories && input.fetchMachineDetail) {
        const detailed = await input
          .fetchMachineDetail(machine.id)
          .catch(() => null)
        if (detailed && pathMatchesMachine(input.cwd, detailed)) {
          matchedMachines.push(detailed)
        }
      }
    }
    if (matchedMachines.length > 0) {
      const requiredMb = input.requiredMb ?? DEFAULT_MIN_MEMORY_MB
      const ranked = matchedMachines
        .map((machine) => ({
          machine,
          admission: evaluateMachineAdmission(machine, input.board, {
            requiredMb,
            parentExecutionId: input.parentExecutionId,
          }),
          cap: evaluateMachineCapacity(
            machine,
            input.board,
            input.parentExecutionId
          ),
        }))
        .sort((a, b) => {
          const aAdmit = a.admission.decision === 'admitted' ? 0 : 1
          const bAdmit = b.admission.decision === 'admitted' ? 0 : 1
          if (aAdmit !== bAdmit) return aAdmit - bAdmit
          return (
            a.cap.workers - b.cap.workers ||
            (b.cap.availableMb ?? -1) - (a.cap.availableMb ?? -1) ||
            a.machine.label.localeCompare(b.machine.label)
          )
        })
      const best = ranked[0]!.machine
      return {
        ok: true,
        target: {
          id: best.id,
          label: best.label,
          local: false,
          machine: best,
          autoPlacedReason: `Working directory ${input.cwd} is not on ${input.localMachineLabel}; placing launch on ${best.label}.`,
        },
      }
    }
  }

  const localMachine =
    input.fleet?.machines.find((machine) => isLocalMachine(machine)) ?? null
  return {
    ok: true,
    target: {
      id: localMachine?.id ?? input.localMachineId,
      label: localMachine?.label ?? input.localMachineLabel,
      local: true,
      machine: localMachine,
    },
  }
}

const KNOWN_REASON_PREFIX =
  /^(MACHINE_AT_CAPACITY|FAIR_SHARE|DEPENDENCY_PENDING|ISSUE_CLAIMED|SCOPE_CONFLICT|OPERATION_LOCK_HELD|ACCOUNT_AUTH_REQUIRED|MACHINE_OFFLINE|MACHINE_DRAINING|DAEMON_NOT_POLLING|DAEMON_BUILD_STALE):\s*(.+)$/

/**
 * An idle daemon polls every 60 s at most (COMMAND_POLL_MAX_MS), so a daemon is
 * not stale until it has missed two polls plus a margin.
 */
export const REMOTE_DAEMON_POLL_STALE_SECONDS = 150

export type RemoteDaemonHold = {
  reasonCode: 'DAEMON_NOT_POLLING' | 'DAEMON_BUILD_STALE'
  line: string
}

type MachineWithDaemonHealth = Machine & {
  lastCommandPollAt?: number | null
  buildStale?: boolean
  daemonBuildStale?: boolean
  buildStatus?: string | null
  facts?: (NonNullable<Machine['facts']> & {
    lastCommandPollAt?: number | null
    buildStale?: boolean
    daemonBuildStale?: boolean
    buildStatus?: string | null
    daemonBuild?: { stale?: boolean; status?: string | null } | null
  }) | null
}

/**
 * Explains why a remote launch is held when the target daemon has not polled
 * recently (> 150 s) or reports a stale build.
 */
export function detectRemoteDaemonHolds(
  machine: Machine | null | undefined,
  options: {
    machineLabel?: string
    nowSeconds?: number
    queuedReason?: string | null
    admissionReasonCode?: string | null
  } = {}
): RemoteDaemonHold[] {
  const holds: RemoteDaemonHold[] = []
  const label = options.machineLabel ?? machine?.label ?? 'remote'
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  const m = machine as MachineWithDaemonHealth | null | undefined

  if (m) {
    const explicitPoll =
      m.lastCommandPollAt !== undefined
        ? m.lastCommandPollAt
        : m.facts?.lastCommandPollAt
    const lastPollAt =
      explicitPoll !== undefined
        ? explicitPoll
        : m.lastHeartbeatAt != null && m.sampledAt != null
          ? Math.max(m.lastHeartbeatAt, m.sampledAt)
          : (m.lastHeartbeatAt ?? m.sampledAt ?? null)

    if (explicitPoll === null) {
      holds.push({
        reasonCode: 'DAEMON_NOT_POLLING',
        line: `held: ${label} daemon not polling since never`,
      })
    } else if (
      typeof lastPollAt === 'number' &&
      Number.isFinite(lastPollAt) &&
      nowSeconds - lastPollAt > REMOTE_DAEMON_POLL_STALE_SECONDS
    ) {
      holds.push({
        reasonCode: 'DAEMON_NOT_POLLING',
        line: `held: ${label} daemon not polling since ${new Date(lastPollAt * 1000).toISOString()}`,
      })
    }
  }

  const staleFromMachine = Boolean(
    m &&
      (m.daemonBuildStale === true ||
        m.buildStale === true ||
        m.buildStatus === 'stale' ||
        m.facts?.daemonBuildStale === true ||
        m.facts?.buildStale === true ||
        m.facts?.buildStatus === 'stale' ||
        m.facts?.daemonBuild?.stale === true ||
        m.facts?.daemonBuild?.status === 'stale' ||
        m.inventories?.tools?.some(
          (tool) =>
            (tool.name === 'eight76' ||
              tool.name === 'eight76-daemon' ||
              tool.name === 'daemon') &&
            typeof tool.version === 'string' &&
            /\bstale\b/i.test(tool.version)
        ))
  )
  const staleFromReason = Boolean(
    options.admissionReasonCode === 'DAEMON_BUILD_STALE' ||
      (options.queuedReason &&
        /\b(daemon build is stale|stale build)\b/i.test(options.queuedReason))
  )
  if (staleFromMachine || staleFromReason) {
    holds.push({
      reasonCode: 'DAEMON_BUILD_STALE',
      line: `held: ${label} daemon build is stale`,
    })
  }

  return holds
}

/** The current dispatch hold for this exact execution, if the board has one. */
export function boardQueueAdmission(
  board: ExecutionBoard | null,
  executionId: string,
  machineId?: string | null
): LaunchAdmission | undefined {
  for (const machine of board?.machines ?? []) {
    if (machine.private || (machineId && machine.machineId !== machineId))
      continue
    const waiting = machine.requests.filter((request) =>
      WAITING_STATES.has(request.state)
    )
    const index = waiting.findIndex((request) => request.key === executionId)
    const request = waiting[index]
    if (request && (request.reasonCode || request.reasonDetail)) {
      return {
        machineId: machine.machineId,
        machineLabel: machine.label,
        decision: 'queued',
        reasonCode: request.reasonCode,
        reason: request.reasonDetail,
        queuePosition: index + 1,
      }
    }
  }
}

export function normalizeQueuedAdmission(input: {
  admission?: LaunchAdmission
  queuedReason?: string
  machineId?: string | null
  machineLabel?: string | null
  suggestedMachines?: SuggestedMachine[]
}): LaunchAdmission {
  const rawReason = input.admission?.reason ?? input.queuedReason ?? null
  let reasonCode = input.admission?.reasonCode ?? null
  let reason = rawReason
  if (rawReason) {
    const match = KNOWN_REASON_PREFIX.exec(rawReason)
    if (match) {
      reasonCode ??= match[1]!
      reason = match[2]!
    } else if (!reasonCode) {
      reasonCode = localReasonCode(rawReason)
    }
  }
  const machineId = input.admission?.machineId ?? input.machineId ?? undefined
  const machineLabel =
    input.admission?.machineLabel ?? input.machineLabel ?? undefined
  const suggested =
    input.suggestedMachines !== undefined
      ? input.suggestedMachines
      : input.admission?.suggestedMachines
  return {
    ...(machineId ? { machineId } : {}),
    ...(machineLabel ? { machineLabel } : {}),
    decision: input.admission?.decision ?? 'queued',
    reasonCode,
    reason: reason ?? 'waiting for admission',
    ...(input.admission?.queuePosition !== undefined
      ? { queuePosition: input.admission.queuePosition }
      : {}),
    ...(input.admission?.numbers ? { numbers: input.admission.numbers } : {}),
    ...(suggested?.length ? { suggestedMachines: suggested } : {}),
    ...(input.admission?.warnings?.length
      ? { warnings: input.admission.warnings }
      : {}),
  }
}

/** Formats the hold reason with code, concrete numbers, and queue position. */
export function formatAdmissionHold(admission: LaunchAdmission): string {
  const code = admission.reasonCode
  let detail = admission.reason?.trim() || 'waiting for admission'
  if (code && detail.startsWith(`${code}:`)) {
    detail = detail.slice(code.length + 1).trim()
  }
  const numbers = admission.numbers
  const extraParts: string[] = []
  if (
    code === 'MACHINE_AT_CAPACITY' &&
    numbers?.workers != null &&
    numbers?.maxWorkers != null &&
    !/\b\d+\b/.test(detail)
  ) {
    extraParts.push(`${numbers.workers}/${numbers.maxWorkers} workers`)
  } else if (
    code === 'FAIR_SHARE' &&
    numbers?.orchestratorQueued != null &&
    !/\b\d+\b/.test(detail)
  ) {
    extraParts.push(
      `${numbers.orchestratorQueued} queued by this orchestrator (limit 1)`
    )
  }
  const combinedDetail = extraParts.length
    ? `${detail} (${extraParts.join(', ')})`
    : detail
  const queueSuffix =
    admission.queuePosition != null
      ? ` (queue #${admission.queuePosition})`
      : ''
  return code
    ? `${code}: ${combinedDetail}${queueSuffix}`
    : `${combinedDetail}${queueSuffix}`
}

export function formatSuggestedMachines(
  suggested?: readonly SuggestedMachine[]
): string | null {
  if (!suggested?.length) return null
  const describe = (m: SuggestedMachine) => {
    const parts: string[] = []
    if (m.availableMb !== null) parts.push(`${m.availableMb} MB available`)
    if (m.maxWorkers !== null)
      parts.push(`${m.workers}/${m.maxWorkers} workers`)
    else parts.push(`${m.workers} workers`)
    return `${m.label} (${parts.join(', ')})`
  }
  const first = suggested[0]!
  if (suggested.length === 1) {
    return `Online machine with room: ${describe(first)}. Re-run with --machine ${first.label}.`
  }
  return `Online machines with room: ${suggested.slice(0, 3).map(describe).join(', ')}. Re-run with --machine ${first.label}.`
}

export function formatDryRunPreview(input: {
  route?: string | null
  machineLabel: string
  machineId: string | null
  local: boolean
  cwd: string
  admission: LaunchAdmission
  autoPlacedReason?: string
}): string {
  const machineDesc = `${input.machineLabel}${input.machineId ? ` (${input.machineId})` : ''}, ${input.local ? 'local' : 'remote'}`
  const verdict =
    input.admission.decision === 'admitted'
      ? 'admitted (would start immediately)'
      : input.admission.decision === 'rejected'
        ? `rejected (${formatAdmissionHold(input.admission)})`
        : `queued (${formatAdmissionHold(input.admission)})`
  const lines = [
    'Dry run (no Brief, Execution, or worker created):',
    `  route: ${input.route || 'auto'}`,
    `  machine: ${machineDesc}`,
    `  cwd: ${input.cwd}`,
    `  admission: ${verdict}`,
  ]
  if (input.autoPlacedReason) {
    lines.push(`  placement: ${input.autoPlacedReason}`)
  }
  const suggestion = formatSuggestedMachines(input.admission.suggestedMachines)
  if (suggestion && input.admission.decision !== 'admitted') {
    lines.push(`  suggestion: ${suggestion}`)
  }
  return lines.join('\n')
}
