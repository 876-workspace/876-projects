import { z } from 'zod'
import { agentRouteHealthSchema } from './route-health.js'

const bytes = z.number().finite().nonnegative()
export const machineFactsSchema = z
  .object({
    os: z.string().min(1).max(100),
    arch: z.string().min(1).max(100),
    kernel: z.string().min(1).max(200),
    cpuModel: z.string().max(500),
    cpuCount: z.number().int().positive(),
    totalMemoryBytes: bytes,
    diskTotalBytes: bytes.nullable(),
    diskFreeBytes: bytes.nullable(),
    osFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()

export const machineSnapshotSchema = z
  .object({
    sampledAt: z.number().int().nonnegative(),
    cpuUtilization: z.number().min(0).max(1).nullable(),
    freeMemoryBytes: bytes,
    availableMemoryBytes: bytes,
    totalMemoryBytes: bytes,
    loadAverage: z.array(z.number().finite().nonnegative()).length(3),
    swapTotalBytes: bytes.nullable(),
    swapFreeBytes: bytes.nullable(),
    cpuPressure: z.number().min(0).max(100).nullable(),
    memoryPressure: z.number().min(0).max(100).nullable(),
    diskTotalBytes: bytes.nullable(),
    diskFreeBytes: bytes.nullable(),
    processIds: z.array(z.string().max(200)).max(1000),
    queuedCount: z.number().int().nonnegative(),
  })
  .strict()

export const machineInventoriesSchema = z
  .object({
    refreshedAt: z.number().int().nonnegative(),
    tools: z
      .array(
        z
          .object({
            name: z.string().min(1).max(100),
            version: z.string().max(500).nullable(),
          })
          .strict()
      )
      .max(50),
    credentials: z
      .array(
        z
          .object({
            path: z.string().max(2000),
            exists: z.boolean(),
            mtime: z.number().nonnegative().nullable(),
          })
          .strict()
      )
      .max(100),
    checkouts: z
      .array(
        z
          .object({
            path: z.string().max(2000),
            repositoryId: z.string().max(200),
            branch: z.string().max(500).nullable(),
            head: z.string().max(100),
            dirty: z.boolean(),
            nodeModules: z.boolean(),
          })
          .strict()
      )
      .max(200),
  })
  .strict()

export const OBSERVED_HARNESSES = [
  'claude',
  'codex',
  'agy',
  'opencode',
  'cline',
  'gemini',
  'aider',
] as const

export const observedProcessSchema = z
  .object({
    pid: z.number().int().positive(),
    /** The kernel's process start tick, so a reused pid is a different process. */
    startTime: z.string().min(1).max(40),
    harness: z.string().min(1).max(40),
    /** Executable names of the parent chain, nearest parent first. */
    parents: z
      .array(
        z
          .object({
            pid: z.number().int().positive(),
            name: z.string().max(100),
          })
          .strict()
      )
      .max(8),
    cwd: z.string().max(2000).nullable(),
    cpuPercent: z.number().min(0).max(100000).nullable(),
    rssBytes: bytes.nullable(),
    /** Config directory of the account the process runs under; Linux only. */
    account: z.string().max(500).nullable(),
    executionId: z.string().max(200).nullable(),
    protected: z.boolean(),
    protectedReason: z.string().max(200).nullable(),
  })
  .strict()

/**
 * Why a process must never be stopped by the daemon or a stop request. Each
 * entry is a rule of the safe-to-stop check.
 */
export const PROTECTED_PROCESS_RULES = [
  'init process',
  'T3 server',
  'cloudflared',
  'VS Code or code-server',
  'VS Code agent host',
  'VS Code terminal',
  'sshd',
  'systemd',
  '876 daemon',
  'Codex app-server',
  'opencode serve',
  'attached terminal session',
] as const

export const STOP_DECISIONS = [
  'protected',
  'keep',
  'candidate',
  'reap',
] as const
export type StopDecision = (typeof STOP_DECISIONS)[number]

/** An observed process the owner or an orchestrator may confirm stopping. */
export const stopCandidateSchema = z
  .object({
    pid: z.number().int().positive(),
    startTime: z.string().min(1).max(40),
    harness: z.string().max(40).nullable(),
    cwd: z.string().max(2000).nullable(),
    executionId: z.string().max(200).nullable(),
    reason: z.string().min(1).max(500),
  })
  .strict()

export const CLEANUP_ITEM_KINDS = [
  'process',
  'worktree',
  'branch',
  'log',
  'dev-server',
  'port',
  'node_modules',
  'pnpm-store',
  'disk',
] as const
const cleanupItemSchema = z
  .object({
    kind: z.enum(CLEANUP_ITEM_KINDS),
    target: z.string().min(1).max(2000),
    reason: z.string().min(1).max(1000),
  })
  .strict()
export type CleanupItem = z.infer<typeof cleanupItemSchema>

/** One cleanup pass on one machine: what was done, proposed and deliberately kept. */
export const cleanupReportSchema = z
  .object({
    trigger: z.enum(['hourly', 'run', 'manual', 'stop']),
    runId: z.string().max(200).nullable(),
    /** The server command this pass answers, if any. */
    commandId: z.string().max(200).nullable(),
    startedAt: z.number().int().nonnegative(),
    finishedAt: z.number().int().nonnegative(),
    actions: z.array(cleanupItemSchema).max(500),
    proposals: z.array(cleanupItemSchema).max(500),
    kept: z.array(cleanupItemSchema).max(500),
    disk: z
      .object({
        path: z.string().max(2000),
        totalBytes: bytes,
        freeBytes: bytes,
        usedPercent: z.number().min(0).max(100),
        alert: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict()

/** A cleanup or stop the server asks one machine's daemon to perform. */
export const machineCommandRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('cleanup'),
      runId: z.string().min(1).max(200).nullable().default(null),
    })
    .strict(),
  z
    .object({
      kind: z.literal('stop'),
      pid: z.number().int().positive(),
      startTime: z.string().min(1).max(40),
    })
    .strict(),
])
export const machineCommandSchema = z.object({
  id: z.string(),
  kind: z.enum(['cleanup', 'stop']),
  runId: z.string().nullable(),
  pid: z.number().int().nullable(),
  startTime: z.string().nullable(),
  requestedBy: z.string(),
  requestedAt: z.number(),
})

export const enrollMachineSchema = z
  .object({
    machineId: z.string().min(1).max(200),
    label: z.string().min(1).max(200),
    role: z.enum(['interactive', 'agents']).default('agents'),
    facts: machineFactsSchema,
  })
  .strict()
export const machineHeartbeatSchema = z
  .object({
    sampledAt: z.number().int().nonnegative().optional(),
    snapshot: machineSnapshotSchema.optional(),
    facts: machineFactsSchema.optional(),
    inventories: machineInventoriesSchema.optional(),
    /** The full set of observed harness processes, sent when it changes. */
    processes: z.array(observedProcessSchema).max(500).optional(),
    /** Observed processes the safe-to-stop rule allows stopping, sent when the set changes. */
    stopCandidates: z.array(stopCandidateSchema).max(200).optional(),
  })
  .strict()
export const fleetAgentSchema = z.object({
  provenance: z.enum(['managed', 'reported', 'observed']),
  harness: z.string().nullable(),
  /** The raw account instance id (a config directory) until accounts are modelled. */
  account: z.string().nullable(),
  model: z.string().nullable(),
  runId: z.string().nullable(),
  executionId: z.string().nullable(),
  pid: z.number().int().nullable(),
  state: z.string(),
  linked: z.boolean(),
  protected: z.boolean(),
  startedAt: z.number().nullable(),
  cwd: z.string().nullable(),
})
export const machineSchema = z.object({
  object: z.literal('machine'),
  id: z.string(),
  label: z.string(),
  role: z.string(),
  online: z.boolean(),
  draining: z.boolean(),
  sampledAt: z.number().nullable(),
  lastHeartbeatAt: z.number().nullable(),
  snapshot: machineSnapshotSchema.nullable(),
  facts: machineFactsSchema.nullable().optional(),
  inventories: machineInventoriesSchema.nullable().optional(),
  learnedLimits: z.array(z.string()),
  agents: z.array(fleetAgentSchema),
  stopCandidates: z.array(stopCandidateSchema),
  /** The latest cleanup pass; the full report only with a machine selected. */
  cleanup: z
    .object({
      trigger: cleanupReportSchema.shape.trigger,
      finishedAt: z.number(),
      actions: z.number().int(),
      proposals: z.number().int(),
      diskUsedPercent: z.number().nullable(),
      diskAlert: z.boolean(),
    })
    .nullable(),
  cleanupReport: cleanupReportSchema.nullable().optional(),
})
export const fleetStatusSchema = z.object({
  object: z.literal('fleet'),
  machines: z.array(machineSchema),
  /** Processes that are never stopped, by rule. */
  protectedRules: z.array(z.string()),
  suspendedRoutes: z.array(agentRouteHealthSchema),
})
export const machineEnrollmentSchema = z.object({
  machineId: z.string(),
  credential: z.string(),
})
export type MachineFacts = z.infer<typeof machineFactsSchema>
export type MachineSnapshot = z.infer<typeof machineSnapshotSchema>
export type ObservedProcess = z.infer<typeof observedProcessSchema>
export type FleetAgent = z.infer<typeof fleetAgentSchema>
export type MachineInventories = z.infer<typeof machineInventoriesSchema>
export type EnrollMachine = z.input<typeof enrollMachineSchema>
export type MachineHeartbeat = z.infer<typeof machineHeartbeatSchema>
export type MachineEnrollment = z.infer<typeof machineEnrollmentSchema>
export type Machine = z.infer<typeof machineSchema>
export type FleetStatus = z.infer<typeof fleetStatusSchema>
export type StopCandidate = z.infer<typeof stopCandidateSchema>
export type CleanupReport = z.infer<typeof cleanupReportSchema>
export type MachineCommandRequest = z.input<typeof machineCommandRequestSchema>
export type MachineCommand = z.infer<typeof machineCommandSchema>

export function machineSummary(machine: Machine): string {
  const snapshot = machine.snapshot
  const capacity = snapshot
    ? `${(snapshot.availableMemoryBytes / 1024 ** 3).toFixed(1)}/${(snapshot.totalMemoryBytes / 1024 ** 3).toFixed(1)} GB free`
    : 'capacity unknown'
  const pressure =
    snapshot?.memoryPressure == null && snapshot?.cpuPressure == null
      ? 'unknown'
      : Math.max(snapshot?.memoryPressure ?? 0, snapshot?.cpuPressure ?? 0) >=
          10
        ? 'high'
        : 'low'
  return `${machine.label} ${capacity}, ${!machine.online ? 'offline' : machine.draining ? 'draining' : `pressure ${pressure}`}${!machine.online && machine.draining ? ', draining' : ''}`
}

export function machinesSummary(fleet: FleetStatus): string {
  return `Machines: ${fleet.machines.map(machineSummary).join('; ') || 'none enrolled'}`
}

const age = (seconds: number) =>
  seconds < 3600
    ? `${Math.max(1, Math.round(seconds / 60))}m`
    : seconds < 86400
      ? `${Math.round(seconds / 3600)}h`
      : `${Math.round(seconds / 86400)}d`

/** One line per agent: harness, account, model, Run, state, provenance and age. */
export function agentLine(agent: FleetAgent, nowSeconds: number): string {
  const parts = [
    agent.harness ?? 'unknown harness',
    agent.account ?? 'unknown account',
    agent.model ?? 'unknown model',
    agent.runId ? `run ${agent.runId}` : 'no run',
    agent.state,
    agent.provenance,
    agent.startedAt === null
      ? 'age unknown'
      : age(nowSeconds - agent.startedAt),
  ]
  return `  ${parts.join(' · ')}${agent.protected ? ' · protected' : ''}${agent.pid === null ? '' : ` · pid ${agent.pid}`}`
}
