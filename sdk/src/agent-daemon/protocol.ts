import type { WorkerStartupNotice } from './startup-notice.js'
import { join } from 'node:path'

import type { AgentEndReason, StoredEndReason } from '../agent-end-reason.js'
import type { CleanupReport, FleetStatus } from '../machines.js'
import type { DelegationRejectReason } from '../delivery/launch-recipe.js'
import type { ExecutionNotice } from '../notices.js'
import type { TapLevel } from '../runtime/tap.js'
import type { RuntimeStatus } from '../types/agent-sessions.js'

export const DAEMON_PROTOCOL = 1
/** Longest `events.next` long-poll the daemon accepts. */
export const DAEMON_MAX_WAIT_MS = 30 * 60_000

/** Runtime directory and file names shared by the daemon and its clients. */
export function daemonPaths(
  homeDir: string,
  env: Record<string, string | undefined> = {}
) {
  const dir = env.PROJECTS_DAEMON_DIR || join(homeDir, '.876', 'daemon')
  return {
    dir,
    socket: join(dir, 'daemon.sock'),
    lock: join(dir, 'daemon.lock'),
    journal: join(dir, 'journal.jsonl'),
    state: join(dir, 'state.json'),
    outbox: join(dir, 'outbox.jsonl'),
    log: join(dir, 'daemon.log'),
    runs: join(dir, 'runs'),
  }
}
export type DaemonPaths = ReturnType<typeof daemonPaths>

/** The systemd user unit that runs the daemon where it is installed. */
export const SYSTEMD_UNIT = 'eight76-daemon.service'
export const systemdUnitPath = (homeDir: string) =>
  join(homeDir, '.config', 'systemd', 'user', SYSTEMD_UNIT)

/**
 * Exit code of a daemon that found the lock held by a live daemon. The unit
 * names it in `RestartPreventExitStatus`, so the service ends instead of
 * restarting for as long as the other daemon lives.
 */
export const DAEMON_LOCK_HELD_EXIT_CODE = 75

export type DaemonRequest = {
  id: string
  method: string
  params: Record<string, unknown>
  protocol: number
}
export type DaemonResponse =
  | { id: string; result: unknown }
  | { id: string; error: { code: string; message: string } }

export type WatchRegisterParams = {
  pid: number
  startTime: string
  executionId?: string
  parentExecutionId?: string
  nativeRef: string
  cwd: string
  briefId?: string
  rexBlock?: string
  t3Thread?: boolean
  threadRef?: string
  /** The tool folder of the session; it never leaves the machine. */
  configDir?: string
}
export type LaunchTapParams = {
  harness: string
  harnessVersion: string | null
  organizationId: string
  projectId: string | null
  level: TapLevel
  nativeSessionId?: string
}

export type LaunchParams = {
  runId?: string
  executionId: string
  parentExecutionId?: string
  briefId?: string
  command: string[]
  env: Record<string, string>
  cwd: string
  maxRuntimeMs?: number
  after?: string[]
  join?: boolean
  minMemoryMb?: number
  /** Display label of the route this launch uses, such as `claude2·claude-sonnet-5-6·high`. */
  route?: string
  /** What the binding records about the launched process. */
  harness?: string
  model?: string
  /** The account instance (config directory) the process runs under. */
  account?: string
  /** Canonical salted account hash used for ledger readings and route health. */
  accountRef?: string
  /** The account label the usage ledger keys notices under. */
  usageAccount?: string
  /** A file the worker writes its report to; the daemon says when it is ready. */
  reportPath?: string
  /** The worker prompt asked the harness to create a goal. */
  goalRequested?: boolean
  tap?: LaunchTapParams
}
/** An alternative enrolled machine that currently has room to run a worker. */
export type SuggestedMachine = {
  machineId: string
  label: string
  availableMb: number | null
  workers: number
  maxWorkers: number | null
  pressure: number | null
}

/** Capacity numbers observed when admission was decided or previewed. */
export type LaunchAdmissionNumbers = {
  availableMb?: number | null
  requiredMb?: number | null
  workers?: number | null
  maxWorkers?: number | null
  pressure?: number | null
  queuedCount?: number | null
  orchestratorQueued?: number | null
}

/** Structured admission decision for a launch, preview, or wait. */
export type LaunchAdmission = {
  machineId?: string
  machineLabel?: string
  decision: 'admitted' | 'queued' | 'rejected'
  reasonCode: string | null
  reason: string | null
  queuePosition?: number | null
  numbers?: LaunchAdmissionNumbers
  suggestedMachines?: SuggestedMachine[]
  /** Fair-share advice for launches that already passed capacity checks. */
  warnings?: { code: string; message: string }[]
}

/** Outcome of `delegation.start`; `code` is a preflight or resolution code. */
export type DelegationStartResult =
  | {
      ok: true
      executionId: string
      /** Display label of the route this launch uses. */
      route: string
      /** The route this launch actually uses, after any explicit effort override. */
      harness?: string
      model?: string
      effort?: string
      state: DaemonEntryPhase
      warnings: string[]
      /** The Rex worker runs but Projects has not recorded its runtime binding; the daemon keeps retrying. */
      bindingPending?: true
      /** Effective working directory (differs from requested cwd when an isolated worktree was created). */
      cwd?: string
      chose?: string
      /** Why a queued worker is not running yet, such as the workers it waits for. */
      queuedReason?: string
      /** Structured admission verdict, hold reason with numbers, and machine info. */
      admission?: LaunchAdmission
    }
  | {
      ok: false
      executionId: string
      route?: string
      code?: string
      /** Set when the launch was refused, never for a runtime failure; only these three values compile. */
      reason?: DelegationRejectReason
      error: string
      details?: Record<string, unknown>
    }
export type DaemonEntryPhase = 'queued' | 'running' | 'exited' | 'finalized'

/**
 * Machine-readable reasons why `eight76 wait` returns when a worker stalls,
 * loses its process, exhausts its account quota, or files a final report.
 */
export const WAIT_REASONS = [
  'quota-exhausted',
  'inactivity-timeout',
  'process-gone',
  'report-final',
] as const
export type WaitReason = (typeof WAIT_REASONS)[number]

/** One process the daemon watches or manages. */
export type DaemonProcessSummary = {
  executionId: string | null
  parentExecutionId: string | null
  nativeRef: string | null
  pid: number | null
  managed: boolean
  phase: DaemonEntryPhase
  cwd: string
  startedAt: number | null
  /** Epoch ms of the latest observed local worker activity (log/tap/report/spawn). */
  lastActivityAt?: number | null
  /** Launch route metadata used to match account quota exhaustion. */
  harness?: string | null
  model?: string | null
  accountRef?: string | null
  account?: string | null
  /** Present once the daemon has detected quota exhaustion for this worker. */
  quotaExhausted?: {
    at: number
    detail?: string | null
    resetsAt?: number | null
  } | null
  runtimeStatus: RuntimeStatus | null
  /** True when the live managed process is running without an 876 observer. */
  unobserved?: boolean
  /** Non-terminal notice when admission or observer connection takes too long. */
  startupNotice?: WorkerStartupNotice
  /** Why a queued managed process has not started yet. */
  queuedReason?: string | null
  /** Latest structured admission decision while queued or recently admitted. */
  admission?: LaunchAdmission | null
  endReason: StoredEndReason | null
  reportId: string | null
}
/** A terminal or stall wait event; `seq` increases with every finalized process. */
export type DaemonEvent = {
  seq: number
  executionId: string | null
  parentExecutionId: string | null
  runtimeStatus:
    | RuntimeStatus
    | 'stalled'
    | 'reported'
    | 'suspended'
    | 'restored'
    | 'healthy'
  endReason: AgentEndReason | null
  /** Machine-readable reason `eight76 wait` returned for quota, inactivity, lost process, or final report. */
  waitReason?: WaitReason | null
  endDetail?: string
  reportId: string | null
  route?: {
    scopeKey: string
    status: 'suspended' | 'restored' | 'healthy'
    reason?: string | null
    resetAt?: number | null
  } | null
}
export type EventsNextParams = {
  parentExecutionId?: string
  executionId?: string
  after?: number
  sinceMs?: number
  /** A watch has its own cursor and must not consume events from wait callers. */
  consume?: boolean
  timeoutMs: number
  any?: boolean
}

export type HeavyClass =
  'check' | 'test' | 'build' | 'install' | 'deploy' | 'migrate'
export type HeavyProvenance = 'queued' | 'guarded' | 'observed'
export type HeavyHolder = {
  pid: number
  startTime: string
  key: string
  jobClass?: HeavyClass
  provenance: HeavyProvenance
  command: string
  rssMb: number
  peakMb: number
  startedAt: number
  who: string
}
export type HeavyVerifyResult = {
  exitCode: number
  durationMs: number
  testCount: number | null
  failureCount: number | null
  outputDigest: string | null
  verificationId: string | null
  status: 'passed' | 'failed' | 'could-not-run'
  summary: string
  startedAt: number
  finishedAt: number
}

export type HeavyRequest = {
  jobClass: HeavyClass
  key: string
  ownerPid: number
  ownerStartTime: string
  executionId?: string
  role?: string
  provenance?: 'queued' | 'guarded'
  command?: string
  who?: string
  fingerprint?: string
  /** The repository the command runs in; measured costs are kept per repository. */
  repository?: string
  /** Declared memory requirement (MB); overrides learned/default class cost. */
  memoryMb?: number
  verify?: { name: string; kind?: string; level?: string; cwd?: string }
}
export type HeavyStatus = {
  id: string
  state: 'queued' | 'admitted' | 'completed' | 'expired' | 'failed'
  reason?: string
  position?: number
  machine?: string
  holder?: HeavyHolder
  retryAfterSec?: number
  shared?: boolean
  verificationId?: string
  verifyResult?: HeavyVerifyResult
}
export type HeavyCheckParams = {
  jobClass?: HeavyClass
}
export type HeavyCheckAdmittedJob = {
  id: string
  key: string
  jobClass: HeavyClass
  provenance: 'queued' | 'guarded'
  costMb: number
  pid: number
  startTime: string
  command: string
  rssMb: number
  peakMb: number
  startedAt: number
  who: string
  executionId?: string
}
export type HeavyCheckQueuedJob = {
  id: string
  key: string
  jobClass: HeavyClass
  provenance: 'queued' | 'guarded'
  position: number
  costMb: number
  who: string
  executionId?: string
  waitedMs: number
  behindKey?: string
  reason?: string
}
export type HeavyCheckObservedTree = {
  pid: number
  startTime: string
  key: string
  command: string
  argv: string[]
  rssMb: number
  cpuCores: number
  startedAt: number
  who: string
  jobClass?: HeavyClass
}
export type HeavyCheckResult = {
  machine: string
  busy: boolean
  busyReason?: string
  concurrencyCap: number
  memAvailableMb: number
  totalMemoryMb: number
  memoryPressure: number
  admitted: HeavyCheckAdmittedJob[]
  queued: HeavyCheckQueuedJob[]
  observed: HeavyCheckObservedTree[]
  holders: HeavyHolder[]
  retryAfterSec?: number
}

export type DaemonMethods = {
  'heavy.enqueue': { params: HeavyRequest; result: HeavyStatus }
  'heavy.status': { params: { id: string }; result: HeavyStatus }
  'heavy.started': {
    params: {
      id: string
      pid: number
      startTime: string
      verificationId?: string
    }
    result: { accepted: boolean }
  }
  'heavy.finish': {
    params: { id: string; expired?: boolean; verifyResult?: HeavyVerifyResult }
    result: { released: true }
  }
  'heavy.check': { params: HeavyCheckParams; result: HeavyCheckResult }
  /** The fleet as the daemon reads it, for a queued job's note about other machines. */
  'heavy.fleet': {
    params: Record<string, never>
    result: { fleet: FleetStatus | null; machineId: string }
  }
  ping: {
    params: Record<string, never>
    result: {
      version: string
      /** Absent on daemons built before ping exposed build provenance. */
      commit?: string
      protocol: number
      pid: number
      startedAt: number
    }
  }
  status: {
    params: Record<string, never>
    result: {
      processes: DaemonProcessSummary[]
      /** Launches whose packages are being installed before they start. */
      installing?: { executionId: string; cwd: string; since: number }[]
      outboxDepth: number
      lastApiError: string | null
      machineHeartbeat?: {
        lastAcknowledgedAt: number | null
        error: string | null
      }
      /** The sessions mirrored to Projects, and what last failed for each. */
      mirror?: {
        sessions: number
        failures: {
          session: string
          call: string
          code: string
          at: number
        }[]
      }
      memoryRssMb: number
      /** Workers running here against the machine's limit, and the memory left for the next one. */
      headroom?: {
        workers: number
        maxWorkers: number | null
        availableMb: number
        memorySampledAt?: number
      }
    }
  }
  'watch.register': { params: WatchRegisterParams; result: { watching: true } }
  launch: {
    params: LaunchParams
    result: {
      accepted: boolean
      state: DaemonEntryPhase
      warnings: string[]
      queuedReason?: string
      admission?: LaunchAdmission
    }
  }
  /** Read-only admission preview for `--dry-run`; never reserves a slot or spawns a process. */
  'admission.preview': {
    params: {
      parentExecutionId?: string
      minMemoryMb?: number
      after?: string[]
    }
    result: LaunchAdmission
  }
  /** Starts a queued delegation Execution: route, preflight, launch. */
  'delegation.start': {
    params: {
      executionId: string
      cwd?: string
      install?: boolean
      worktree?: boolean
      worktreeSetup?: import('../daemon-commands.js').WorktreeSetup
      maxRuntimeMs?: number
      reportPath?: string
      grants?: string[]
      capabilities?: string[]
    }
    result: DelegationStartResult
  }
  cancel: {
    params: { executionId: string; reason?: string }
    result: { cancelled: boolean }
  }
  children: {
    params: { parentExecutionId?: string; parentNativeRef?: string }
    result: { children: DaemonProcessSummary[] }
  }
  'events.next': {
    params: EventsNextParams
    result: { event: DaemonEvent | null }
  }
  /**
   * Holds until the launch for an Execution has started, ended or the wait
   * runs out. The daemon waits; the caller makes no model turn and no polling call.
   */
  'admission.wait': {
    params: { executionId: string; timeoutMs: number }
    result: {
      state: 'queued' | 'running' | 'ended' | 'unknown'
      reason: string | null
    }
  }
  /**
   * The local edit check: allow, extend or block for the paths a tool is about
   * to change. Answers repeat edits and known blocks from the daemon's index;
   * asks the server once per session per unclaimed path.
   */
  'paths.check': {
    params: {
      /** The caller's Projects session; without one only blocks are answered. */
      sessionId?: string
      cwd: string
      /** Absolute, or relative to cwd. */
      paths: string[]
    }
    result: {
      decision: 'allow' | 'extend' | 'block'
      /** One line for a block, or a warning that comes with an allow. */
      line: string | null
    }
  }
  /** Resolves when no live claim holds the Issue (or at timeout); woken by index changes, not polling. */
  'claims.wait': {
    params: { issue: string; timeoutMs: number }
    result: { released: boolean; line: string }
  }
  'notices.unseen': {
    params: { executionId: string }
    result: { notices: ExecutionNotice[] }
  }
  'notices.seen': {
    params: { executionId: string; ids: string[] }
    result: { seen: string[]; count: number }
  }
  shutdown: { params: Record<string, never>; result: { stopping: true } }
  /** Runs a cleanup pass now: daemon-owned removals plus proposals. */
  'fleet.cleanup': {
    params: { runId?: string | null }
    result: CleanupReport
  }
  /** Checks every tracked process now; dead ones end as lost before the reply. */
  sweep: { params: Record<string, never>; result: { swept: true } }
  /** Rechecks the safe-to-stop rule for one process and stops it if allowed. */
  'fleet.stop': {
    params: { pid: number; startTime: string; requestedBy?: string }
    result: CleanupReport
  }
}
export type DaemonMethod = keyof DaemonMethods

/** Frames are one JSON document per line. */
export const encodeFrame = (message: DaemonRequest | DaemonResponse) =>
  `${JSON.stringify(message)}\n`

/** Splits a byte stream into complete lines; keeps the unfinished tail. */
export function createFrameReader(onFrame: (line: string) => void) {
  let buffer = ''
  return (chunk: Buffer | string) => {
    buffer += String(chunk)
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line) onFrame(line)
      index = buffer.indexOf('\n')
    }
  }
}
