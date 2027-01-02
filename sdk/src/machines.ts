import { z } from 'zod'
import { AGENT_ACTIVITY_KINDS } from './agent-activity.js'
import { SESSION_STATE_LIMITS } from './session-states.js'
import {
  operationLockSchema,
  type OperationLock,
} from './types/operation-locks.js'
import {
  accountKindSchema,
  accountPlanSummarySchema,
  accountStatusSchema,
} from './accounts.js'
import {
  agentRouteHealthSchema,
  type AgentRouteHealth,
} from './route-health.js'
import {
  fleetAccountReadinessSchema,
  fleetReadyNowSchema,
} from './fleet-readiness.js'
import {
  formatLimitQuantity,
  limitProvenanceLabel,
  type UsageLimitReading,
  formatResetDuration,
  formatUsageReadingAge,
  formatUsageWindowStatus,
  usageWindowStatus,
  usageLimitReadingSchema,
  usageReadingAge,
} from './usage-ledger.js'

const bytes = z.number().finite().nonnegative()
export const MACHINE_HEAVY_CLASSES = [
  'check',
  'test',
  'build',
  'install',
  'deploy',
  'migrate',
] as const
export const machineHeavyClassSchema = z.enum(MACHINE_HEAVY_CLASSES)
export const machineHeavyEntryClassSchema = z.enum([
  ...MACHINE_HEAVY_CLASSES,
  'observed',
])

export const machineHeavyEntrySchema = z
  .object({
    key: z.string().min(1).max(200),
    class: machineHeavyEntryClassSchema,
    provenance: z.enum(['queued', 'guarded', 'observed']),
    who: z.string().min(1).max(300),
    startedAt: z.number().int().nonnegative(),
    rssMb: z.number().finite().nonnegative(),
    peakMb: z.number().finite().nonnegative(),
    pidStart: z.string().min(1).max(80),
  })
  .strict()

export const machineHeavyWaiterSchema = z
  .object({
    key: z.string().min(1).max(200),
    class: machineHeavyClassSchema,
    position: z.number().int().positive(),
    who: z.string().min(1).max(300),
    waitedMs: z.number().finite().nonnegative().optional(),
    behindKey: z.string().min(1).max(200).optional(),
  })
  .strict()

export const machineHeavySnapshotSchema = z
  .object({
    entries: z.array(machineHeavyEntrySchema).max(200),
    waiters: z.array(machineHeavyWaiterSchema).max(200),
    learnedLimits: z.array(z.string().min(1).max(300)).max(200).optional(),
    memAvailableMb: z.number().finite().nonnegative(),
    availableMemoryBytes: bytes,
    memoryPressure: z.number().min(0).max(100).nullable(),
  })
  .strict()

/**
 * What `eight76 heavy stats` knows about one machine, trimmed for the fleet:
 * per-key p90 cost and duration, keys that cannot fit, and daily wait and
 * exit-75 counts.
 */
export const machineHeavyStatsSchema = z
  .object({
    sinceDays: z.number().int().min(1).max(365),
    computedAt: z.number().int().nonnegative(),
    keys: z
      .array(
        z
          .object({
            key: z.string().min(1).max(200),
            p90PeakMb: z.number().finite().nonnegative(),
            p90DurationMs: z.number().finite().nonnegative(),
            samples: z.number().int().nonnegative(),
            machineMb: z.number().finite().nonnegative(),
          })
          .strict()
      )
      .max(100),
    cannotFit: z
      .array(
        z
          .object({
            key: z.string().min(1).max(200),
            reason: z.string().min(1).max(500),
          })
          .strict()
      )
      .max(100),
    daily: z
      .array(
        z
          .object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            waitMinutes: z.number().finite().nonnegative(),
          })
          .strict()
      )
      .max(90),
    totals: z
      .object({
        waitMinutes: z.number().finite().nonnegative(),
      })
      .strict(),
  })
  .strict()

export const t3LinkedEnvironmentSchema = z
  .object({
    id: z.string().min(1).max(200),
    label: z.string().max(200).nullable().optional(),
    url: z.string().max(1000).nullable().optional(),
    status: z.string().max(100).nullable().optional(),
  })
  .strict()

const harnessIntegrationStateSchema = z.enum([
  'configured',
  'not-configured',
  'unknown',
])
const harnessCheckResultSchema = z.enum([
  'version-detected',
  'version-unavailable',
])

export const installedToolSchema = z
  .object({
    harnessKey: z.string().min(1).max(100),
    binary: z.string().min(1).max(100),
    path: z.string().min(1).max(2000),
    version: z.string().min(1).max(100).nullable(),
    mcpState: harnessIntegrationStateSchema.optional(),
    hooksState: harnessIntegrationStateSchema.optional(),
    checkResult: harnessCheckResultSchema.optional(),
  })
  .strict()

export const machineFactsSchema = z
  .object({
    os: z.string().min(1).max(100),
    arch: z.string().min(1).max(100),
    osVersion: z.string().min(1).max(500).optional(),
    kernel: z.string().min(1).max(200),
    cpuModel: z.string().max(500),
    cpuCount: z.number().int().positive(),
    totalMemoryBytes: bytes,
    diskTotalBytes: bytes.nullable(),
    diskFreeBytes: bytes.nullable(),
    osFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    runtimes: z
      .array(
        z
          .object({
            kind: z.literal('rex'),
            version: z.string().min(1).max(100),
            apiRevision: z.number().int().nonnegative(),
            healthy: z.boolean(),
          })
          .strict()
      )
      .max(10)
      .optional(),
    t3EnvironmentId: z.string().min(1).max(200).nullable().optional(),
    t3Version: z.string().min(1).max(100).nullable().optional(),
    t3LinkedEnvironments: z
      .array(t3LinkedEnvironmentSchema)
      .max(50)
      .nullable()
      .optional(),
    installedTools: z.array(installedToolSchema).max(50).optional(),
    installedToolsSampledAt: z.number().int().nonnegative().optional(),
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
    workerHeadroom: z
      .strictObject({
        workers: z.number().int().nonnegative(),
        maxWorkers: z.number().int().nonnegative().nullable(),
      })
      .optional(),
    heavy: machineHeavySnapshotSchema.optional(),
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

export const machineInventoryReportSchema = machineInventoriesSchema.extend({
  accountModels: z
    .array(
      z.strictObject({
        accountRef: z.string().min(1).max(200),
        harnessKey: z.string().min(1).max(100),
        models: z.array(z.string().trim().min(1).max(200)).min(1).max(500),
      })
    )
    .max(100)
    .optional(),
})
export type MachineInventoryReport = z.infer<
  typeof machineInventoryReportSchema
>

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
    /** Process start timestamp (unix seconds), when the platform reports age/start time. */
    startedAt: z.number().int().nonnegative().nullable().optional(),
    /** Config directory of the account the process runs under; Linux only. */
    account: z.string().max(500).nullable(),
    executionId: z.string().max(200).nullable(),
    protected: z.boolean(),
    protectedReason: z.string().max(200).nullable(),
    t3Thread: z.boolean().optional(),
    threadRef: z.string().max(200).nullable().optional(),
    runRef: z.string().max(200).nullable().optional(),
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
    /** Who may see the machine; omitted keeps `private` (the enrolling user only). */
    visibility: z.enum(['private', 'organization']).optional(),
  })
  .strict()
export const machineVisibilitySchema = z.enum(['private', 'organization'])
/** The accounts a machine wants to read now; each is read by one machine at a time. */
export const collectionLeaseRequestSchema = z
  .object({ accountRefs: z.array(z.string().min(1).max(200)).min(1).max(100) })
  .strict()
export const collectionLeaseSchema = z.object({
  /** Accounts this machine may read now; the lease lasts 10 minutes. */
  granted: z.array(z.string()),
  /** Accounts another machine is reading, with that machine and the lapse time. */
  held: z.array(
    z.object({
      accountRef: z.string(),
      holderMachineId: z.string(),
      expiresAt: z.number(),
    })
  ),
})
export type CollectionLeaseRequest = z.infer<
  typeof collectionLeaseRequestSchema
>
export type CollectionLease = z.infer<typeof collectionLeaseSchema>
/** A title may arrive uncut; both sides cut it with `normalizeTodos`. */
const reportedTodoSchema = z
  .object({
    key: z.string().min(1).max(200),
    title: z.string().max(10_000),
    status: z.enum(['pending', 'in_progress', 'done', 'skipped']),
  })
  .strict()
const reportedSessionStateSchema = z
  .object({
    session: z.string().min(1).max(200),
    /** Null for a sub-agent, which has no process of its own. */
    process: z.enum(['running', 'exited']).nullable(),
    /** Null when the tool keeps no list, or its record cannot be read. */
    todos: z
      .object({
        fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
        /** Sent only when the server asked for them. */
        items: z
          .array(reportedTodoSchema)
          .max(SESSION_STATE_LIMITS.todos)
          .refine(
            (items) =>
              new Set(items.map((item) => item.key)).size === items.length,
            'Each key may appear once.'
          )
          .optional(),
      })
      .strict()
      .nullable(),
    unreadable: z.string().max(200).optional(),
    /** Replaces the stored line; null clears it, absent leaves it unconfirmed. */
    activity: z
      .object({
        text: z.string().max(1000),
        kind: z.enum(AGENT_ACTIVITY_KINDS),
        /** Unix seconds. */
        at: z.number().int().nonnegative(),
      })
      .strict()
      .nullable()
      .optional(),
    model: z.string().min(1).max(200).optional(),
    effort: z.string().min(1).max(100).optional(),
    folder: z.string().max(1000).optional(),
    branch: z.string().max(300).optional(),
  })
  .strict()
/** Everything a machine holds about its sessions, in one request. */
export const machineSessionStatesSchema = z
  .object({
    sessions: z
      .array(reportedSessionStateSchema)
      .max(SESSION_STATE_LIMITS.sessions)
      .refine(
        (sessions) =>
          new Set(sessions.map((entry) => entry.session)).size ===
          sessions.length,
        'Each session may appear once.'
      ),
  })
  .strict()
export type MachineSessionStates = z.infer<typeof machineSessionStatesSchema>
export type ReportedSessionState = MachineSessionStates['sessions'][number]
export const machineSessionStateResultSchema = z.object({
  session: z.string(),
  state: z.enum(['confirmed', 'todos-needed', 'refused']),
  reason: z
    .enum(['not-on-this-machine', 'session-ended', 'not-found'])
    .optional(),
})
export type MachineSessionStateResult = z.infer<
  typeof machineSessionStateResultSchema
>
/** One answer for each session sent, in the same order. */
export const machineSessionStatesResponseSchema = z.object({
  object: z.literal('list'),
  data: z.array(machineSessionStateResultSchema),
})
export type MachineSessionStatesResponse = z.infer<
  typeof machineSessionStatesResponseSchema
>
/** Paths one managed checkout has changed and not committed; paths only, never content. */
export const checkoutReportSchema = z.object({
  /** Hash of the checkout path; the path itself stays on the machine. */
  checkout: z.string().min(1).max(200),
  repository: z.string().min(1).max(300),
  branch: z.string().min(1).max(300).nullable(),
  /** The session whose process tree has the checkout as cwd; absent is unattributed. */
  executionId: z.string().min(1).max(200).nullable().optional(),
  paths: z.array(z.string().min(1).max(1000)).max(500),
})
export type CheckoutReport = z.infer<typeof checkoutReportSchema>
export const machineHeartbeatSchema = z
  .object({
    sampledAt: z.number().int().nonnegative().optional(),
    snapshot: machineSnapshotSchema.optional(),
    facts: machineFactsSchema.optional(),
    inventories: machineInventoryReportSchema.optional(),
    /**
     * The full set of observed harness processes, sent when it changes; null
     * when the machine can no longer scan, so the set is unknown.
     */
    processes: z.array(observedProcessSchema).max(500).nullable().optional(),
    /** Observed processes the safe-to-stop rule allows stopping, sent when the set changes. */
    stopCandidates: z.array(stopCandidateSchema).max(200).optional(),
    /** Heavy-work statistics, sent when they change and at most every ten minutes. */
    heavyStats: machineHeavyStatsSchema.optional(),
    t3EnvironmentId: z.string().min(1).max(200).nullable().optional(),
    t3Version: z.string().min(1).max(100).nullable().optional(),
    t3LinkedEnvironments: z
      .array(t3LinkedEnvironmentSchema)
      .max(50)
      .nullable()
      .optional(),
    /** The full set of checkouts with uncommitted changes, sent when it changes. */
    checkouts: z.array(checkoutReportSchema).max(100).optional(),
    /** Every open session, with the fingerprint of its list and no items. */
    sessionStates: machineSessionStatesSchema.shape.sessions.optional(),
  })
  .strict()
/** One session execution bound to a machine, for the daemon's orphan check and the usage rescan. */
export const machineOpenSessionSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  briefId: z.string().nullable(),
  nativeRef: z.string().nullable(),
  provider: z.string(),
  authority: z.string(),
  /** The runtime binding's status (`starting`, `connected`, `running`, …). */
  status: z.string(),
  pid: z.number().int().nullable(),
  pidStartTime: z.string().nullable(),
  startedAt: z.string().nullable(),
  heartbeatAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  endedAt: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  /** Input and output of the usage stored for this execution. */
  usageTokens: z.number().int().nullable().optional(),
})
/** Turns the list of open sessions into one of all sessions that left usage files. */
export const machineSessionsQuerySchema = z.object({
  ended: z.literal('true'),
  /** Unix seconds; sessions that started earlier and ended are left out. */
  since: z.coerce.number().int().nonnegative().optional(),
  /** Every execution of this one's native session. */
  executionId: z.string().min(1).max(200).optional(),
  /** The last ID of the page before. */
  after: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
})
export type MachineSessionsQuery = {
  ended: 'true'
  since?: number
  executionId?: string
  after?: string
  limit?: number
}
export const machineOpenSessionsResponseSchema = z.array(
  machineOpenSessionSchema
)
export type MachineOpenSession = z.infer<typeof machineOpenSessionSchema>
export const acceptedT3ExecutionSchema = z.object({
  executionId: z.string(),
  organizationId: z.string(),
  threadRef: z.string(),
  runRef: z.string().nullable(),
  environmentUrl: z.string().nullable(),
})
export const machineHeartbeatResponseSchema = z.object({
  draining: z.boolean(),
  repositories: z.array(
    z.object({ id: z.string(), url: z.string().nullable() })
  ),
  commands: z.array(machineCommandSchema).default([]),
  acceptedT3Executions: z.array(acceptedT3ExecutionSchema).optional(),
  /** Changes whenever any claim or uncommitted work does; the daemon refreshes its path index when it moves. */
  claimsVersion: z.string().optional(),
  /** One answer for each of the `sessionStates` sent, in the same order. */
  sessionStates: z.array(machineSessionStateResultSchema).optional(),
})
export const fleetAgentSchema = z.object({
  provenance: z.enum(['managed', 'reported', 'observed']),
  harness: z.string().nullable(),
  accountRef: z.string().nullable(),
  accountLabel: z.string().nullable(),
  model: z.string().nullable(),
  runId: z.string().nullable(),
  executionId: z.string().nullable(),
  pid: z.number().int().nullable(),
  state: z.string(),
  linked: z.boolean(),
  protected: z.boolean(),
  startedAt: z.number().nullable(),
  cwd: z.string().nullable(),
  t3Thread: z.boolean().optional(),
  threadRef: z.string().nullable().optional(),
  runRef: z.string().nullable().optional(),
  /** What the session is working on, from its title; null when it has none. */
  title: z.string().nullable().optional(),
  /** The newest heartbeat or runtime update, for bindings. */
  lastSeenAt: z.number().nullable().optional(),
  /** Executions of the same Run folded into this row; absent means one. */
  attempts: z.number().int().positive().optional(),
  /** Every Execution folded into this row, newest first, when it folds more than one. */
  executionIds: z.array(z.string()).optional(),
})
export const machineSystemSchema = z.object({
  os: z.string().nullable(),
  osVersion: z.string().nullable(),
  arch: z.string().nullable(),
  kernel: z.string().nullable(),
  cpuModel: z.string().nullable(),
  cpuCount: z.number().int().nullable(),
  totalMemoryBytes: bytes.nullable(),
  diskTotalBytes: bytes.nullable(),
  diskFreeBytes: bytes.nullable(),
})
export const harnessInstallationSchema = installedToolSchema.extend({
  id: z.string(),
  mcpState: harnessIntegrationStateSchema,
  hooksState: harnessIntegrationStateSchema,
  checkResult: harnessCheckResultSchema,
  source: z.literal('daemon'),
  lastSeenAt: z.number().int().nonnegative(),
})
export type HarnessInstallation = z.infer<typeof harnessInstallationSchema>

export const machineSchema = z.object({
  object: z.literal('machine'),
  id: z.string(),
  label: z.string(),
  role: z.string(),
  ownerUserId: z.string().nullable().optional(),
  visibility: machineVisibilitySchema.optional(),
  online: z.boolean(),
  draining: z.boolean(),
  sampledAt: z.number().nullable(),
  lastHeartbeatAt: z.number().nullable(),
  snapshot: machineSnapshotSchema.nullable(),
  facts: machineFactsSchema.nullable().optional(),
  system: machineSystemSchema.optional(),
  harnessInstallations: z.array(harnessInstallationSchema).optional(),
  inventories: machineInventoriesSchema.nullable().optional(),
  t3EnvironmentId: z.string().nullable().optional(),
  t3Version: z.string().nullable().optional(),
  t3LinkedEnvironments: z
    .array(t3LinkedEnvironmentSchema)
    .nullable()
    .optional(),
  learnedLimits: z.array(z.string()),
  /** Agents with a live heartbeat or a process seen on the machine. */
  agents: z.array(fleetAgentSchema),
  /**
   * Bindings still marked running with no heartbeat for 15 minutes and no
   * process on the machine, one row per Run.
   */
  stuckAgents: z.array(fleetAgentSchema).optional(),
  locks: z.array(operationLockSchema).optional(),
  stopCandidates: z.array(stopCandidateSchema),
  heavyStats: machineHeavyStatsSchema.nullable().optional(),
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
/** Recorded percent changes of one window: `[observedAt, usedPercent | null]`. */
export const fleetAccountHistorySchema = z.object({
  harnessKey: z.string(),
  bucket: z.string(),
  windowKind: z.string(),
  scopeModel: z.string().nullable(),
  points: z.array(z.tuple([z.number().int(), z.number().nullable()])),
})
/** Aggregated account state, enrolled machines, tightest window, suspensions, and bucket readings. */
export const fleetAccountSchema = z.object({
  accountRef: z.string(),
  label: z.string(),
  displayName: z.string().nullable().optional(),
  providerKey: z.string(),
  kind: accountKindSchema,
  planLabel: z.string().nullable().optional(),
  plan: accountPlanSummarySchema.nullable().optional(),
  status: accountStatusSchema,
  machines: z.array(z.string()),
  /** The installs that read this account. */
  installs: z
    .array(
      z.object({
        machineId: z.string(),
        harnessKey: z.string(),
        configLocation: z.string(),
      })
    )
    .optional(),
  /** Duplicate labels or local config folders that resolved to this same account. */
  duplicateLabels: z.array(z.string()).optional(),
  tightestWindow: usageLimitReadingSchema.nullable(),
  suspendedModels: z.array(z.string()),
  stale: z.boolean(),
  nextAvailableAt: z.number().int().nullable(),
  windows: z.array(usageLimitReadingSchema),
  /** Change-only history per window, newest last; only readings the server recorded. */
  history: z.array(fleetAccountHistorySchema).optional(),
  /** The machine reading this account now; null when no collector holds a live lease. */
  collector: z
    .object({ machineId: z.string(), expiresAt: z.number().int() })
    .nullable()
    .optional(),
  /** The account's one state, computed by the server with `fleetAccountReadiness`. */
  readiness: fleetAccountReadinessSchema.optional(),
})
export const fleetStatusSchema = z.object({
  object: z.literal('fleet'),
  machines: z.array(machineSchema),
  /** Processes that are never stopped, by rule. */
  protectedRules: z.array(z.string()),
  suspendedRoutes: z.array(agentRouteHealthSchema),
  accounts: z.array(fleetAccountSchema),
  clearedWindows: z.array(usageLimitReadingSchema).optional(),
  /** Per harness, where work can run now; computed by the server with `fleetReadyNow`. */
  readyNow: z.array(fleetReadyNowSchema).optional(),
})
/** The fleet's accounts alone, for reads that need no machines or agents. */
export const fleetAccountListSchema = z.object({
  object: z.literal('fleet_accounts'),
  accounts: z.array(fleetAccountSchema),
})
export type FleetAccountList = z.infer<typeof fleetAccountListSchema>
export const machineEnrollmentSchema = z.object({
  machineId: z.string(),
  credential: z.string(),
  accountRefSalt: z.string(),
})
export type T3LinkedEnvironment = z.infer<typeof t3LinkedEnvironmentSchema>
export type InstalledTool = z.infer<typeof installedToolSchema>
export type AcceptedT3Execution = z.infer<typeof acceptedT3ExecutionSchema>
export type MachineHeartbeatResponse = z.infer<
  typeof machineHeartbeatResponseSchema
>
export type MachineFacts = z.infer<typeof machineFactsSchema>
export type MachineHeavyClass = z.infer<typeof machineHeavyClassSchema>
export type MachineHeavyEntryClass = z.infer<
  typeof machineHeavyEntryClassSchema
>
export type MachineHeavyEntry = z.infer<typeof machineHeavyEntrySchema>
export type MachineHeavyWaiter = z.infer<typeof machineHeavyWaiterSchema>
export type MachineHeavyStats = z.infer<typeof machineHeavyStatsSchema>
export type MachineHeavySnapshot = z.infer<typeof machineHeavySnapshotSchema>
export type MachineSnapshot = z.infer<typeof machineSnapshotSchema>
export type ObservedProcess = z.infer<typeof observedProcessSchema>
export type FleetAccount = z.infer<typeof fleetAccountSchema>

function fleetAccountHarnessName(account: FleetAccount): string {
  const harness = account.installs?.[0]?.harnessKey ?? account.providerKey
  return (
    (
      { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' } as Record<
        string,
        string
      >
    )[harness] ?? harness
  )
}

export function fleetAccountName(account: FleetAccount): string {
  return [
    fleetAccountHarnessName(account),
    account.planLabel,
    account.displayName && `· ${account.displayName}`,
  ]
    .filter(Boolean)
    .join(' ')
}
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

export function operationLockLine(
  lock: OperationLock,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
  const remaining = Math.max(0, Math.round(lock.expiresAt - nowSeconds))
  return `  lock ${lock.scope} holder=${lock.holderExecutionId} machine=${lock.machineId} fence=${lock.fencingToken} (${remaining}s remaining, expiresAt ${lock.expiresAt})`
}

export function machineSummary(machine: Machine): string {
  const snapshot = machine.snapshot
  const capacity = snapshot
    ? `${(snapshot.availableMemoryBytes / 1024 ** 3).toFixed(1)}/${(snapshot.totalMemoryBytes / 1024 ** 3).toFixed(1)} GB free`
    : 'capacity unknown'
  const pressureLevel = (psi: number | null | undefined) =>
    psi == null ? 'unknown' : psi >= 10 ? 'high' : 'low'
  const pressure = `memory pressure ${pressureLevel(snapshot?.memoryPressure)}, CPU pressure ${pressureLevel(snapshot?.cpuPressure)}`
  const workers = machine.online ? snapshot?.workerHeadroom : null
  const workerText = workers
    ? `, workers ${workers.workers}${workers.maxWorkers === null ? ' (no slot cap)' : `/${workers.maxWorkers}`}`
    : ''
  const heavy = snapshot?.heavy
  const heavyText =
    heavy && (heavy.entries.length > 0 || heavy.waiters.length > 0)
      ? `, heavy ${heavy.entries.length} running${heavy.waiters.length ? `, ${heavy.waiters.length} waiting` : ''}`
      : ''
  return `${machine.label} ${capacity}, ${!machine.online ? 'offline' : machine.draining ? 'draining' : pressure}${!machine.online && machine.draining ? ', draining' : ''}${workerText}${heavyText}`
}

export function machinesSummary(fleet: FleetStatus): string {
  return `Machines: ${fleet.machines.map(machineSummary).join('; ') || 'none enrolled'}`
}

export function unlinkedInstallsNote(count: number | null): string {
  return count === null ? '' : ` (${count} installs not linked)`
}

export function quotaCheckIn(
  accounts: readonly FleetAccount[],
  now = Math.floor(Date.now() / 1000),
  suspendedRoutes: readonly AgentRouteHealth[] = []
) {
  const nameOf = (account: FleetAccount) =>
    `${account.providerKey}\0${account.label}`
  const entriesByName = new Map<string, number>()
  for (const account of accounts)
    entriesByName.set(
      nameOf(account),
      (entriesByName.get(nameOf(account)) ?? 0) + 1
    )
  const readings = accounts.map((account) => {
    // A billing or authentication refusal shows its cause instead of a stale reading.
    const refusal = suspendedRoutes.find(
      (route) =>
        route.status === 'suspended' &&
        route.reason === 'auth' &&
        route.accountRef === account.accountRef
    )
    const currentRows = account.windows.filter((row) => !row.cleared)
    const observedAt = currentRows.reduce<number | null>(
      (latest, row) => Math.max(latest ?? row.observedAt, row.observedAt),
      null
    )
    const percentByReading = new Map<UsageLimitReading, number>()
    const windows = currentRows
      .flatMap((row) => {
        if (refusal || (row.resetsAt !== null && row.resetsAt <= now)) return []
        const remaining =
          row.state === 'exhausted'
            ? 0
            : row.usedPercent !== null
              ? 100 - row.usedPercent
              : row.used !== null && row.limit !== null && row.limit > 0
                ? 100 * (1 - row.used / row.limit)
                : null
        if (remaining === null) return []
        const left = Math.max(0, Math.min(100, remaining))
        percentByReading.set(row, left)
        return [
          {
            bucket: row.bucket,
            windowKind: row.windowKind,
            scopeModel: row.scopeModel,
            remainingPercent: left,
            observedAt: row.observedAt,
            ...(row.receivedAt === undefined
              ? {}
              : { receivedAt: row.receivedAt }),
            ...usageWindowStatus(row, now),
            ...usageReadingAge(row.observedAt, now),
          },
        ]
      })
      .sort(
        (a, b) =>
          a.remainingPercent - b.remainingPercent || b.observedAt - a.observedAt
      )
    const planName = account.plan?.name ?? null
    const accountHeading = planName
      ? [
          fleetAccountHarnessName(account),
          account.displayName && `· ${account.displayName}`,
        ]
          .filter(Boolean)
          .join(' ')
      : fleetAccountName(account)
    return {
      accountRef: account.accountRef,
      label: `${accountHeading} (${account.label})${planName ? ` · ${planName}` : ''}`,
      paused: account.status === 'disabled',
      observedAt,
      windows,
      /** Every window with its status, including those with nothing left to quote. */
      refusal: refusal ? (refusal.detail ?? 'authentication refusal') : null,
      windowLines: currentRows
        .map((row) => {
          const left = percentByReading.get(row)
          const value =
            left !== undefined
              ? `${Number(left.toFixed(1))}% left`
              : refusal
                ? `refused: ${refusal.detail ?? 'authentication refusal'}`
                : row.resetsAt !== null && row.resetsAt <= now
                  ? 'needs verification'
                  : row.unit === 'usd' &&
                      (row.used !== null || row.limit !== null)
                    ? formatLimitQuantity(row)
                    : 'remaining unknown'
          const scope = row.scopeModel ? ` (${row.scopeModel})` : ''
          const observed = `${new Date(row.observedAt * 1000).toISOString()} (${formatResetDuration(Math.max(0, now - row.observedAt))} ago, ${formatUsageWindowStatus(row, now)})`
          const reset =
            row.resetsAt === null
              ? 'reset unknown'
              : `${row.resetsAt > now ? 'resets' : 'last reset'} ${new Date(row.resetsAt * 1000).toISOString()}`
          return {
            order: left ?? Infinity,
            text: `${value} in ${row.bucket}/${row.windowKind}${scope} · ${observed} · source: ${limitProvenanceLabel(row.provenance)} · ${reset}`,
          }
        })
        .sort((a, b) => a.order - b.order)
        .map((line) => line.text),
      /** How many entries share this label and provider; null when only this one does. */
      unlinkedInstalls:
        entriesByName.get(nameOf(account))! > 1
          ? entriesByName.get(nameOf(account))!
          : null,
      ...(observedAt === null
        ? { ageSeconds: null, stale: null }
        : usageReadingAge(observedAt, now)),
    }
  })
  const latestObservedAt = readings.reduce<number | null>(
    (latest, account) =>
      account.observedAt === null
        ? latest
        : Math.max(latest ?? account.observedAt, account.observedAt),
    null
  )
  const underTenPercent = readings
    .filter((account) =>
      account.windows.some((window) => window.remainingPercent < 10)
    )
    .map((account) => account.accountRef)
  return {
    latestObservedAt,
    ...(latestObservedAt === null
      ? { ageSeconds: null, stale: null }
      : usageReadingAge(latestObservedAt, now)),
    accounts: readings,
    underTenPercent,
    text: [
      latestObservedAt === null
        ? 'Quota readings unavailable.'
        : `Latest quota reading ${formatUsageReadingAge(latestObservedAt, now)}.`,
      ...readings.map((account) => {
        const detail = account.refusal?.startsWith(
          'Codex refresh token revoked on '
        )
          ? `refused: ${account.refusal}`
          : account.windowLines.length
            ? account.windowLines.join('; ')
            : account.refusal
              ? `refused: ${account.refusal}`
              : 'no reading'
        return `${account.label}${underTenPercent.includes(account.accountRef) ? ' (under 10%)' : ''}${unlinkedInstallsNote(account.unlinkedInstalls)}${account.paused ? ' (paused)' : ''} · ${detail}`
      }),
    ].join('\n'),
  }
}

export type QuotaCheckIn = ReturnType<typeof quotaCheckIn>

const age = (seconds: number) =>
  seconds < 3600
    ? `${Math.max(1, Math.round(seconds / 60))}m`
    : seconds < 86400
      ? `${Math.round(seconds / 3600)}h`
      : `${Math.round(seconds / 86400)}d`

const heavyAge = (seconds: number) =>
  seconds < 60 ? `${Math.max(0, Math.round(seconds))}s` : age(seconds)

/** One line per agent: harness, account, model, Run, state, provenance and age. */
export function agentLine(agent: FleetAgent, nowSeconds: number): string {
  const parts = [
    agent.harness ?? 'unknown harness',
    agent.accountLabel ?? agent.accountRef ?? 'unknown account',
    agent.model ?? 'unknown model',
    agent.runId ? `run ${agent.runId}` : 'no run',
    agent.state,
    agent.provenance,
    agent.startedAt === null
      ? 'age unknown'
      : age(nowSeconds - agent.startedAt),
  ]
  return `  ${parts.join(' · ')}${agent.protected ? ' · protected' : ''}${agent.pid === null ? '' : ` · pid ${agent.pid}`}${agent.t3Thread ? ' · t3-thread' : ''}${agent.threadRef ? ` · thread:${agent.threadRef}` : ''}`
}

/** One line per active heavy workload entry on a machine. */
export function heavyEntryLine(
  entry: MachineHeavyEntry,
  nowSeconds: number
): string {
  return `  heavy running ${entry.key} · ${entry.class} · ${entry.provenance} · ${entry.who} · ${(entry.rssMb / 1024).toFixed(1)} GB (peak ${(entry.peakMb / 1024).toFixed(1)} GB) · ${heavyAge(nowSeconds - entry.startedAt)} · pid ${entry.pidStart}`
}

/** One line per heavy waiter queued on a machine. */
export function heavyWaiterLine(waiter: MachineHeavyWaiter): string {
  const behind = waiter.behindKey ? ` · behind ${waiter.behindKey}` : ''
  const waited =
    waiter.waitedMs !== undefined
      ? ` · waited ${Math.round(waiter.waitedMs / 1000)}s`
      : ''
  return `  heavy waiting #${waiter.position} ${waiter.key} · ${waiter.class} · ${waiter.who}${behind}${waited}`
}
