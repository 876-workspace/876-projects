import { createHash, randomUUID } from 'node:crypto'
import {
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { uptime } from 'node:os'
import { dirname, join } from 'node:path'

import type {
  DaemonEvent,
  DaemonPaths,
  DaemonProcessSummary,
  EventsNextParams,
  LaunchAdmission,
  LaunchAdmissionNumbers,
  LaunchParams,
  WatchRegisterParams,
} from '@876/projects/agent-daemon'
import {
  DEFAULT_STARTUP_NOTICE_MS,
  workerStartupNotice,
} from '@876/projects/agent-daemon'
import { formatEndReason } from '@876/projects/agent-end-reason'
import { classifyEndFace, endFaceSummary } from './end-face.js'
import {
  parseNativeRef,
  processStartTime,
  removePidEntry,
} from '@876/projects/agent-lineage'
import { readState } from '@876/projects/agent-session-state'

import type {
  AgentSession,
  AgentSessionStatus,
  ExecutionReport,
} from '@876/projects'

import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import { discardWorkerPrompt } from '../harnesses/worker-prompt-input.js'
import type { HookEvent, HookHarness } from '../integration/hook-normalize.js'

import {
  ADMISSION_RECHECK_MS,
  BOARD_RENEW_MS,
  availableMemoryMb,
  DEFAULT_MIN_MEMORY_MB,
  capacityWarnings,
  lowMemoryWarning,
  workerAdmissionHold,
  WORKER_MEMORY_WARMUP_MS,
  memoryPressure,
} from './queue.js'
import type { BriefScope, DaemonApi } from './api.js'
import { readMachineCredential } from './machine-monitor.js'
import {
  captureBaseline,
  changesSince,
  checkScope,
  remoteUrl,
  type Changes,
  type ScopeCheck,
} from './baseline.js'
import {
  classifyExit,
  kernelOomKilled,
  type ExitClassification,
  type OomTarget,
  endedWithReportsUnknown,
} from './classify.js'
import {
  NO_ROUND,
  type AdmissionRound,
  type PostableLaunch,
  type ServerAdmission,
} from './admission-board.js'
import { requestExitClass } from './request-exit-class.js'
import { queueHeartbeats, HEARTBEAT_MS } from './heartbeat.js'
import type { Journal } from './journal.js'
import type { Delivery, Outbox, QueuedOp } from './outbox.js'
import {
  detectScopeSupport,
  pruneRunLogs,
  readLogTail,
  runLogPath,
  spawnManaged,
  terminateGroup,
  workerScopeUnit,
  type ScopeSupport,
  type Spawned,
} from './processes.js'
import { guardedPath } from './guard-bin.js'
import {
  isHarnessServiceHost,
  findWorkerAgyHubs,
  harnessOf,
  isAgyHubProcess,
  liveProcessGroup,
  readExecutionMatches,
  readProcfs,
  readPs,
  type ProcessTable,
  type RawProcess,
} from './observer.js'
import {
  buildRecoveryReport,
  CLEAN_EXIT_NOTICE,
  earlyHarnessError,
  lastToolMessage,
  recoverySourceRef,
} from './recovery-report.js'
import { LAUNCH_SETTLE_MS } from './exit-reasons.js'
import {
  readWorkerFileReport,
  workerFileReport,
  workerFileSourceRef,
  reportFileState,
} from './worker-file-report.js'
import {
  readWorkerReport,
  REPORT_POLL_MS,
  REPORT_WAIT_MS,
  type LeftReport,
  type WorkerReportRead,
} from './report-fallback.js'
import {
  captureUsage as captureUsageFor,
  createUsageCaptureState,
  type UsageCaptureState,
} from './usage-capture.js'
import { configFolderEnv } from './session-artifacts.js'
import { identifySession } from './resume.js'
import { recordLaunchedHarnessModel } from './preflight.js'
import {
  dropPartialFirstLine,
  isEight76RefusalLine,
  isTracingLine,
} from '../end-reason.js'
import { parseHarnessEnd, type QuotaParse } from './quota-parsers.js'
import {
  formatAccountQuotaDetail,
  normalizeLaunchHarness,
  parseIsoMs,
  routeScopeMatchesWorker,
  waitReasonFor,
  type AccountQuotaChecker,
} from './wait-health.js'
import { hostEnvironmentFromProcess } from '../env.js'
import type { HarnessId } from '../harness.js'
import {
  formatEndNotice,
  formatLeftoverProcessesList,
  formatLeftoverProcessesNote,
} from './notices.js'
import { createBucketMap, readBucketOverrides } from './buckets.js'
import {
  applyEvent,
  type DaemonState,
  type Entry,
  type ExitCause,
  type ExitRecord,
  type JournalEvent,
  type StoppedLeftoverProcess,
} from './state.js'
import { endClassOf } from './taps/end-class.js'
import { createLaunchTap, type LaunchTap, type LaunchTapRuntime } from './launch-tap.js'
import { isProcessAlive, scanPidRegistry } from './watcher.js'

export const SHARED_TREE_WARNING = (cwd: string) =>
  `Another worker is active in ${cwd}. Workers in one tree see each other's changes; give them disjoint scopePaths or separate trees.`

export type EngineTiming = {
  pollMs: number
  scanMs: number
  heartbeatMs: number
  admissionMs: number
  /** Advisory delay after queue entry or spawn; 0 disables notices. */
  startupNoticeMs: number
  startupWindowMs: number
  /** A managed worker that ends this soon without a report never started; 0 disables. */
  failedLaunchMs: number
  startupPollMs: number
  /** How often a connected managed worker checks the API for server-side cancellation. */
  sessionPollMs: number
  reportWaitMs: number
  reportPollMs: number
  killGraceMs: number
  /** Grace period after a worker leader exits while descendants remain before stopping them. */
  leftoverGraceMs: number
  /** A report file counts as final once it has been unchanged this long. */
  reportStableMs: number
  /** Finalized entries stay available to `wait` this long. */
  retainMs: number
  /** How long a queued launch keeps waiting when an --after dependency cannot be read from the server. */
  dependencyUnreadableMs: number
  /** How often a running managed worker checks its account's quota cache. */
  quotaPollMs: number
  /** How often scan() re-checks server-live sessions on this machine for dead PIDs. */
  orphanReconcileMs: number
}
export const DEFAULT_TIMING: EngineTiming = {
  pollMs: 2000,
  scanMs: 10_000,
  heartbeatMs: HEARTBEAT_MS,
  admissionMs: ADMISSION_RECHECK_MS,
  startupNoticeMs: DEFAULT_STARTUP_NOTICE_MS,
  startupWindowMs: 240_000,
  failedLaunchMs: LAUNCH_SETTLE_MS,
  startupPollMs: 30_000,
  // A backstop only: a cancel arrives on the command channel and the harness
  // log and tap already show activity and quota refusals.
  sessionPollMs: 120_000,
  reportWaitMs: REPORT_WAIT_MS,
  reportPollMs: REPORT_POLL_MS,
  killGraceMs: 10_000,
  leftoverGraceMs: 120_000,
  reportStableMs: 60_000,
  retainMs: 24 * 3_600_000,
  dependencyUnreadableMs: 10 * 60_000,
  quotaPollMs: 15_000,
  orphanReconcileMs: 10 * 60_000,
}

/**
 * Returns a cancellation detail when the server explicitly cancelled the
 * execution, or null. An Issue closing or a Run ending is not a cancellation.
 */
export function serverCancellationReason(
  session: Pick<AgentSession, 'processStatus' | 'endReason'>
): string | null {
  if (session.processStatus === 'cancelled') {
    return session.endReason?.detail ?? 'Execution cancelled on server'
  }
  // Closing an Issue or ending a Run never stops a live worker (PROJ-107).
  return null
}

export type { LaunchTapRuntime } from './launch-tap.js'

export type EngineTapOptions = LaunchTapRuntime & {
  handleHook?: (harness: HookHarness, event: HookEvent) => Promise<void>
  pollMs?: number
}

export type EngineOptions = {
  homeDir: string
  paths: DaemonPaths
  machineId: string
  machineLabel?: string
  state: DaemonState
  journal: Journal
  outbox: Outbox
  api: () => DaemonApi | null
  log: (message: string) => void
  now?: () => number
  timing?: Partial<EngineTiming>
  onScan?: () => void
  readMeminfo?: () => Promise<string>
  /** Reads /proc/pressure/memory; tests inject it. */
  readPressure?: () => Promise<string>
  /** The shared execution board: the server claims capacity before this machine's own checks. */
  admission?: ServerAdmission
  /** Most memory one worker's scope may use (systemd MemoryMax); unset leaves it uncapped. */
  workerMemoryMaxMb?: number
  /**
   * A directory of heavy-command guard links (tsc, vitest, next, pnpm…)
   * put first on every managed worker's PATH, so its builds and tests wait in
   * the heavy queue instead of running beside every other worker's.
   */
  guardBinDir?: string
  /** Most managed workers that run at once; without it nothing caps them. */
  maxWorkers?: number
  maxWorkersProvider?: () => Promise<number | undefined>
  /** Give each worker its own systemd scope so a daemon crash leaves it running. */
  workerScopes?: boolean
  /** Which systemd manager can give a worker its own scope; tests inject it. */
  scopeSupport?: () => ScopeSupport
  /** Whether the kernel log names the worker's processes or scope in an out-of-memory kill; tests inject it. */
  oomKilled?: (target: OomTarget, sinceMs: number) => Promise<boolean>
  /** The process table, for the live-children check; tests inject it. */
  processTable?: () => Promise<ProcessTable>
  /** Signals a PID or process group (-pid); tests inject it. */
  signalProcess?: (pid: number, signal: NodeJS.Signals) => void
  /** Reads a PID's kernel startTime before signaling; tests inject it. */
  verifyProcessStartTime?: (pid: number) => Promise<string | null>
  /** When this machine booted (epoch ms); a process older than that did not survive a restart. */
  bootedAt?: number
  machine?: {
    tick(
      processIds: string[],
      queuedCount: number,
      force?: boolean,
      workerHeadroom?: { workers: number; maxWorkers: number | null }
    ): Promise<void>
    readonly isDraining: boolean
  }
  /** Resume and transcript facts for the terminal runtime update. */
  sessionArtifacts?: (
    entry: Entry,
    session: AgentSession | null
  ) => Promise<Record<string, unknown> | null>
  onManagedExit?: (
    entry: Entry,
    classification: ExitClassification,
    outputTail: string,
    report: LeftReport
  ) => Promise<void>
  onStartupFailure?: (
    entry: Entry,
    classification: ExitClassification,
    outputTail: string
  ) => Promise<boolean>
  onStartupEvidence?: (
    entry: Entry,
    classification: ExitClassification,
    outputTail: string
  ) => Promise<void>
  onModelTurnSucceeded?: (entry: Entry, observedAt: number) => Promise<void>
  /** True when the mirror reports this session's process to the server. */
  mirrored?: (executionId: string) => boolean
  /** Called on each admission pass for a launch that stays queued or held. */
  onLaunchWaiting?: (accountRef: string) => void
  /** Checks whether a running worker's account+bucket hit its quota limit. */
  checkAccountQuota?: AccountQuotaChecker
  tap?: EngineTapOptions
  /** Resolves an external T3 thread id by cwd for T3-hosted child processes. */
  resolveT3Thread?: (cwd: string) => Promise<string | null>
  /** Additional live workers owned by another runtime (for example Rex). */
  externalWorkers?: () => number
  /** Additional live workers reported to the shared execution board. */
  externalBoardWorkers?: () => ReadonlyArray<{
    key: string
    pid?: number | null
    startTime?: string | null
  }>
}

type Waiter = {
  filter: (entry: Entry) => boolean
  any?: boolean
  after?: number
  resolve: (event: DaemonEvent | null) => void
  timer: ReturnType<typeof setTimeout>
}

const isTerminal = (entry: Entry) => entry.phase === 'finalized'
const TERMINAL_REMOTE_STATUSES = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
])

function isRemoteSessionTerminal(
  session: Pick<AgentSession, 'endedAt' | 'state' | 'processStatus'>
): boolean {
  return (
    session.endedAt != null ||
    session.state === 'ended' ||
    (session.processStatus != null &&
      TERMINAL_REMOTE_STATUSES.has(session.processStatus))
  )
}

export type AdmissionWaitResult = {
  state: 'queued' | 'running' | 'ended' | 'unknown'
  /** The last reason the launch waited, while it is still queued. */
  reason: string | null
}

/** Maps the machine's own refusal text to the board's reason code. */
export function localReasonCode(
  reason: string
): 'MACHINE_AT_CAPACITY' | 'DEPENDENCY_PENDING' | null {
  if (reason.startsWith('waiting for')) return 'DEPENDENCY_PENDING'
  if (/workers? running|^memory pressure /.test(reason))
    return 'MACHINE_AT_CAPACITY'
  return null
}

type DepLookup =
  | { state: 'terminal' }
  | { state: 'running' }
  | { state: 'not_found'; reason: string }
  | { state: 'unreadable'; reason: string }

/** A worker is launched here or attached to a Brief or parent Execution; a root session is not. */
const isWorker = (entry: Entry) =>
  entry.managed || !!entry.parentExecutionId || !!entry.briefId
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Owns the watched and managed processes and their lifecycle to the API. */
/** processes.ts keeps this many characters of a run log. */
const LIVE_TAIL_CHARS = 16_000
/** Descendant pids remembered per worker for OOM attribution. */
const MAX_SEEN_DESCENDANTS = 2_000
/** How much of a log's start is scanned for the first harness event. */
const LOG_HEAD_BYTES = 64 * 1024

function textHasEvent(tail: string): boolean {
  return tail.split(/\r?\n/).some((line) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) return false
    try {
      const parsed: unknown = JSON.parse(trimmed)
      return !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    } catch {
      return false
    }
  })
}

/** Whether any complete JSON event line sits in the first 64 KB of the log, read from offset 0. */
async function logHeadHasEvent(logPath: string): Promise<boolean> {
  try {
    const handle = await open(logPath, 'r')
    try {
      const buffer = Buffer.alloc(LOG_HEAD_BYTES)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      return textHasEvent(buffer.toString('utf8', 0, bytesRead))
    } finally {
      await handle.close()
    }
  } catch {
    return false
  }
}

/** True for `report:<recovery ref>` with or without a `:quota:<n>` suffix. */
export function isRecoveryReportKey(key: string, executionId: string) {
  const base = `report:${recoverySourceRef(executionId)}`
  return key === base || key.startsWith(`${base}:quota:`)
}

export class Engine {
  readonly state: DaemonState
  private readonly timing: EngineTiming
  private readonly now: () => number
  private readonly timers: ReturnType<typeof setInterval>[] = []
  private readonly launchRequests = new Map<
    string,
    ReturnType<Engine['requestLaunch']>
  >()
  private readonly children = new Map<string, Spawned>()
  private readonly taps = new Map<string, LaunchTap>()
  private readonly observers = new Map<string, string>()
  private readonly launchTapRuntime = new Map<string, LaunchTapRuntime>()
  private readonly intents = new Map<
    string,
    { cause: ExitCause; detail: string | null }
  >()
  /** Leader exit captured while descendants or process-group members were still alive. */
  private readonly pendingExits = new Map<
    string,
    {
      cause: ExitCause
      code?: number | null
      signal?: string | null
      known?: boolean
      detail?: string | null
      leaderExitedAt: number
    }
  >()
  /** Descendants stopped after the leftover grace period for an entry. */
  private readonly leftoverStopped = new Map<
    string,
    Map<string, StoppedLeftoverProcess>
  >()
  /** Non-leader descendants (pid -> startTime) observed under a running entry. */
  private readonly trackedDescendants = new Map<string, Map<number, string>>()
  /** Every descendant pid ever seen under a managed entry, for OOM attribution after it ends. */
  private readonly seenDescendantPids = new Map<string, Set<number>>()
  /** Per entry, processes whose environ was read without finding the Execution id. */
  private readonly envChecked = new Map<string, Set<string>>()
  /** Entries whose process tree is being stopped (SIGTERM sent; SIGKILL at deadline). */
  private readonly stoppingEntries = new Map<
    string,
    {
      deadline: number
      signaled: Set<string>
      killed: Set<string>
      timer: ReturnType<typeof setTimeout> | null
    }
  >()
  private readonly connected = new Set<string>()
  private readonly bound = new Set<string>()
  private readonly pollingStartup = new Map<string, number>()
  private readonly pollingSession = new Map<string, number>()
  private readonly consumed = new Map<string, number>()
  private readonly finalizing = new Map<string, Entry>()
  private readonly markingObserverRefused = new Set<string>()
  private readonly retrying = new Set<string>()
  private readonly modelRecorded = new Map<string, Promise<void>>()
  private readonly liveEvidence = new Map<
    string,
    { parsed: QuotaParse; startup: boolean; detectedAt: number }
  >()
  /** Latest real worker activity timestamp (ms) per running entry. */
  private readonly lastActivityAt = new Map<string, number>()
  /** Latest successful model turn timestamp (Unix seconds) per running entry. */
  private readonly lastModelSuccessAt = new Map<string, number>()
  /** Run log file stat snapshots used to track live log activity and avoid redundant reads. */
  private readonly lastLogStat = new Map<
    string,
    { size: number; mtimeMs: number; unchangedPolls: number }
  >()
  /** Run log stat snapshots used to sample activity between polls. */
  private readonly lastActivityStat = new Map<
    string,
    { size: number; mtimeMs: number }
  >()
  private readonly pollingQuota = new Map<string, number>()
  private lastOrphanReconcileAt = 0
  /** Entries whose run log has shown a JSON harness event; a truncated tail never resets it. */
  private readonly sawHarnessEvent = new Set<string>()
  /** Workers seen changing files or writing their report, whether or not they reached 876. */
  private readonly worked = new Set<string>()
  private heartbeatTicks = 0
  /** Per entry: how far its session files are read and what was sent. */
  private readonly usageCaptures = new Map<string, UsageCaptureState>()
  private readonly queuedReason = new Map<string, string>()
  private readonly queuedAdmission = new Map<string, LaunchAdmission>()
  /** Per entry with a report path: the file's last change and when it stopped changing. */
  private readonly reportWatch = new Map<
    string,
    { mtimeMs: number; size: number; stableSince: number }
  >()
  private waiters: Waiter[] = []
  private routeEvents: DaemonEvent[] = []
  /** Entries first discovered only via PID scan, before an explicit hook/attach registration. */
  private readonly scanOnlyEntries = new Set<string>()
  /** Secondary PIDs (e.g., harness child under a tmux pane or managed launcher) mapped to their Execution. */
  private readonly pidExecutionAliases = new Map<string, string>()
  /** Remote --after dependencies already confirmed terminal on the server (immutable). */
  private readonly endedRemoteDeps = new Set<string>()
  /** Shared in-flight remote dependency lookups, keyed by Execution ID. */
  private readonly depInFlight = new Map<string, Promise<DepLookup>>()
  /** When an unreadable remote dependency first failed to read, keyed by `entryId\0depId`. */
  private readonly depUnreadableSince = new Map<string, number>()
  /** Queued entries currently inside their spawn critical section. */
  private readonly spawning = new Set<string>()
  /** Queued entries currently being evaluated by `admitEntry`. */
  private readonly admittingEntries = new Set<string>()
  /** Queued entries that requested a re-check while `admitEntry` was in flight. */
  private readonly admitEntryAgain = new Set<string>()
  private polling = false
  private scanning = false
  private stopped = false

  private maxWorkers: number | undefined
  private readonly warmWorkers = new Map<
    string,
    { mb: number; until: number }
  >()
  /** Server reservations held by queued or just-started entries, by entry id. */
  private readonly serverLeases = new Map<string, string>()
  private renewingBoard = false
  private lastBoardRenewAt = Number.NEGATIVE_INFINITY
  private admissionWaiters: {
    executionId: string
    resolve: (result: AdmissionWaitResult) => void
  }[] = []

  constructor(private readonly options: EngineOptions) {
    this.state = options.state
    this.now = options.now ?? Date.now
    this.timing = { ...DEFAULT_TIMING, ...options.timing }
    this.maxWorkers = options.maxWorkers
  }

  private async refreshMaxWorkers() {
    const provider = this.options.maxWorkersProvider
    if (!provider) return
    try {
      this.maxWorkers = (await provider()) ?? this.options.maxWorkers
    } catch (error) {
      this.options.log(`could not refresh maxWorkers: ${String(error)}`)
    }
  }

  private isCurrentRunning(entry: Entry): boolean {
    return (
      !this.stopped &&
      this.state.entries[entry.id] === entry &&
      entry.phase === 'running'
    )
  }

  private record(event: Omit<JournalEvent, 'ts'>): Promise<void> {
    const full = { ts: this.now(), ...event }
    applyEvent(this.state, full)
    return this.options.journal.append([full])
  }

  private entries() {
    return Object.values(this.state.entries)
  }

  private byExecution(executionId: string) {
    const matches = this.entries().filter(
      (entry) => entry.executionId === executionId
    )
    return (
      matches.find((entry) => entry.managed) ??
      matches.find((entry) => entry.phase !== 'finalized') ??
      matches[0]
    )
  }

  private clearStop(entryId: string) {
    const state = this.stoppingEntries.get(entryId)
    if (state?.timer) clearTimeout(state.timer)
    this.stoppingEntries.delete(entryId)
  }

  private readProcessTable(): Promise<ProcessTable> {
    if (this.options.processTable) return this.options.processTable()
    return process.platform === 'linux' ? readProcfs() : readPs()
  }

  private isAgyWorker(entry: Entry): boolean {
    if (entry.launch?.harness === 'agy') return true
    const cmd = entry.launch?.command
    return Boolean(cmd && cmd.length > 0 && harnessOf('', cmd) === 'agy')
  }

  private areOnlyManagedHubLeftovers(
    entry: Entry,
    members: readonly RawProcess[],
    table: ProcessTable
  ): boolean {
    if (!entry.managed) return false
    const nonLeader = members.filter(
      (proc) => proc.pid !== entry.pid && proc.pid !== process.pid
    )
    if (nonLeader.length === 0) return false
    const hubPids = new Set(
      nonLeader.filter((proc) => isAgyHubProcess(proc)).map((proc) => proc.pid)
    )
    if (hubPids.size === 0) return false
    const underHub = (proc: RawProcess): boolean => {
      if (hubPids.has(proc.pid)) return true
      let cur: RawProcess | undefined = proc
      for (let hops = 0; hops < 16 && cur; hops += 1) {
        if (hubPids.has(cur.ppid)) return true
        if (cur.ppid <= 1 || cur.ppid === cur.pid) break
        cur = table.get(cur.ppid)
      }
      return false
    }
    return nonLeader.every(underHub)
  }

  private async liveMembers(
    entry: Entry,
    providedTable?: ProcessTable,
    scanEnv = false
  ): Promise<RawProcess[]> {
    if (!entry.pid) return []
    const table = providedTable ?? (await this.readProcessTable())
    const launchedAt = entry.spawnedAt ?? entry.registeredAt
    const maxAgeSeconds =
      entry.startTime === null
        ? Math.max(0, (this.now() - launchedAt) / 1000) + 2
        : null
    if (
      scanEnv &&
      !this.options.processTable &&
      entry.managed &&
      entry.executionId
    ) {
      let checked = this.envChecked.get(entry.id)
      if (!checked) {
        checked = new Set()
        this.envChecked.set(entry.id, checked)
      }
      await readExecutionMatches(
        table,
        entry.executionId,
        entry.startTime,
        undefined,
        checked,
        maxAgeSeconds
      )
    }
    const tracked = this.trackedDescendants.get(entry.id)
    const groupMembers = liveProcessGroup(table, entry.pid, entry.startTime, {
      tracked,
      executionId: entry.managed ? entry.executionId : null,
      excludePid: process.pid,
      maxAgeSeconds,
    })
    const byPid = new Map(groupMembers.map((proc) => [proc.pid, proc]))
    if (entry.managed && this.isAgyWorker(entry)) {
      const otherActiveCwds = new Set<string>()
      for (const other of this.entries()) {
        if (
          other.id === entry.id ||
          (other.phase !== 'running' && other.phase !== 'queued')
        )
          continue
        if (other.cwd) otherActiveCwds.add(other.cwd.replace(/\/+$/, '') || '/')
      }
      const hubs = findWorkerAgyHubs(table, {
        pid: entry.pid,
        startTime: entry.startTime,
        executionId: entry.executionId,
        cwd: entry.cwd,
        maxAgeSeconds,
        excludePid: process.pid,
        otherActiveCwds,
      })
      for (const proc of hubs) byPid.set(proc.pid, proc)
    }
    const members = [...byPid.values()]
    if (members.some((proc) => proc.pid !== entry.pid)) {
      let seen = tracked
      if (!seen) {
        seen = new Map()
        this.trackedDescendants.set(entry.id, seen)
      }
      const alivePids = new Set(members.map((proc) => proc.pid))
      for (const pid of seen.keys()) {
        if (!alivePids.has(pid)) seen.delete(pid)
      }
      let ever = this.seenDescendantPids.get(entry.id)
      if (!ever && entry.managed) {
        ever = new Set()
        this.seenDescendantPids.set(entry.id, ever)
      }
      for (const proc of members) {
        if (proc.pid === entry.pid) continue
        seen.set(proc.pid, proc.startTime)
        if (ever && ever.size < MAX_SEEN_DESCENDANTS) ever.add(proc.pid)
      }
    } else if (tracked) {
      this.trackedDescendants.delete(entry.id)
      this.envChecked.delete(entry.id)
    }
    return members
  }

  private async isEntryAlive(
    entry: Entry,
    providedTable?: ProcessTable,
    scanEnv = false
  ): Promise<{ alive: boolean; members: RawProcess[] }> {
    if (!entry.pid) return { alive: false, members: [] }
    const members = await this.liveMembers(entry, providedTable, scanEnv)
    if (members.length > 0) return { alive: true, members }
    if (await isProcessAlive(entry.pid, entry.startTime))
      return { alive: true, members: [] }
    if (
      process.platform !== 'linux' &&
      !this.options.processTable &&
      entry.managed
    ) {
      try {
        process.kill(-entry.pid, 0)
        return { alive: true, members: [] }
      } catch {
        /* Group gone. */
      }
    }
    return { alive: false, members: [] }
  }

  private signalMember(pid: number, signal: NodeJS.Signals) {
    if (pid <= 1 || pid === process.pid) return
    const send = this.options.signalProcess ?? process.kill
    try {
      send(pid, signal)
    } catch {
      /* Already gone. */
    }
  }

  private async stopTick(
    entry: Entry,
    members: readonly RawProcess[],
    now: number,
    table?: ProcessTable
  ) {
    const state = this.stoppingEntries.get(entry.id)
    if (!state || !entry.pid) return
    const send = this.options.signalProcess ?? process.kill
    const verifyStart = this.options.verifyProcessStartTime ?? processStartTime
    const escalate = now >= state.deadline
    const sig: NodeJS.Signals = escalate ? 'SIGKILL' : 'SIGTERM'
    const sent = escalate ? state.killed : state.signaled
    const groupKey = `group:${entry.pid}`
    if (!sent.has(groupKey)) {
      sent.add(groupKey)
      const leader = table?.get(entry.pid)
      const leaderReused =
        leader !== undefined &&
        entry.startTime !== null &&
        leader.startTime !== entry.startTime
      if (entry.managed && !leaderReused) {
        try {
          send(-entry.pid, sig)
        } catch {
          if (await isProcessAlive(entry.pid, entry.startTime))
            this.signalMember(entry.pid, sig)
        }
      } else if (await isProcessAlive(entry.pid, entry.startTime)) {
        this.signalMember(entry.pid, sig)
      }
    }
    for (const proc of members) {
      if (proc.pid === process.pid || proc.pid === entry.pid) continue
      const key = `${proc.pid}:${proc.startTime}`
      if (sent.has(key)) continue
      sent.add(key)
      if ((await verifyStart(proc.pid)) !== proc.startTime) continue
      if (proc.pgid === proc.pid && proc.pid !== process.pid) {
        try {
          send(-proc.pid, sig)
        } catch {
          this.signalMember(proc.pid, sig)
        }
      } else {
        this.signalMember(proc.pid, sig)
      }
    }
  }

  private recordLeftoverProcesses(
    entry: Entry,
    members: readonly RawProcess[]
  ): StoppedLeftoverProcess[] {
    let tracked = this.leftoverStopped.get(entry.id)
    if (!tracked) {
      tracked = new Map()
      this.leftoverStopped.set(entry.id, tracked)
    }
    for (const proc of members) {
      if (proc.pid === process.pid || proc.pid === entry.pid) continue
      const key = `${proc.pid}:${proc.startTime}`
      if (!tracked.has(key)) {
        tracked.set(key, {
          pid: proc.pid,
          name: proc.name,
          ...(proc.args.length > 0 ? { args: proc.args } : {}),
        })
      }
    }
    if (tracked.size === 0 && entry.pid) {
      tracked.set(`group:${entry.pid}`, {
        pid: entry.pid,
        name: 'process-group',
      })
    }
    return [...tracked.values()]
  }

  private async markObserverRefused(entry: Entry, reason: string | null) {
    const latest = this.state.entries[entry.id]
    if (!latest || !latest.managed || latest.phase !== 'running') return
    if (latest.observerRefused || this.markingObserverRefused.has(entry.id))
      return
    this.markingObserverRefused.add(entry.id)
    try {
      if (latest.executionId) {
        await this.options.outbox.enqueue(
          `ru:${latest.executionId}:running-unobserved`,
          latest.executionId,
          {
            kind: 'runtime-update',
            body: {
              runtimeStatus: 'running',
              metadata: {
                observed: false,
                unobserved: true,
                ...(reason ? { observerError: reason } : {}),
              },
            },
          }
        )
      }
      if (!this.isCurrentRunning(latest) || latest.observerRefused) return
      await this.record({
        type: 'observer.refused',
        id: entry.id,
        patch: {
          observerRefused: true,
          observerRefusedReason: reason,
          runtimeStatus: latest.runtimeStatus ?? 'running',
        },
      })
    } finally {
      this.markingObserverRefused.delete(entry.id)
    }
  }

  private async markObserverRegistered(entry: Entry) {
    const latest = this.state.entries[entry.id]
    if (!latest || !latest.observerRefused) return
    if (latest.executionId) {
      await this.options.outbox.enqueue(
        `ru:${latest.executionId}:observed`,
        latest.executionId,
        {
          kind: 'runtime-update',
          body: {
            metadata: {
              observed: true,
              unobserved: false,
            },
          },
        }
      )
    }
    if (this.state.entries[entry.id] !== latest || !latest.observerRefused)
      return
    await this.record({
      type: 'observer.registered',
      id: entry.id,
      patch: {
        observerRefused: false,
        observerRefusedReason: null,
      },
    })
  }

  private async beginStop(entry: Entry) {
    if (!this.isCurrentRunning(entry) || !entry.pid) return
    let state = this.stoppingEntries.get(entry.id)
    if (!state) {
      const deadline = this.now() + this.timing.killGraceMs
      const timer = setTimeout(() => {
        if (!this.isCurrentRunning(entry)) return
        void (async () => {
          const table = await this.readProcessTable()
          if (!this.isCurrentRunning(entry)) return
          const members = await this.liveMembers(entry, table, true)
          if (!this.isCurrentRunning(entry)) return
          await this.stopTick(
            entry,
            members,
            Math.max(this.now(), deadline),
            table
          )
        })().catch(() => undefined)
      }, this.timing.killGraceMs)
      timer.unref()
      state = {
        deadline,
        signaled: new Set(),
        killed: new Set(),
        timer,
      }
      this.stoppingEntries.set(entry.id, state)
    }
    const table = await this.readProcessTable()
    if (!this.isCurrentRunning(entry)) return
    const members = await this.liveMembers(entry, table, true)
    if (!this.isCurrentRunning(entry)) return
    await this.stopTick(entry, members, this.now(), table)
  }

  private activeExecutionOwner(executionId: string, excludeId: string) {
    return this.entries().find(
      (other) =>
        other.id !== excludeId &&
        other.executionId === executionId &&
        (other.phase === 'running' || other.phase === 'queued')
    )
  }

  /**
   * True when an observed entry must not claim or finalize `executionId`
   * because a managed launch, external runtime, another machine, or another
   * live process on this machine already owns it.
   */
  private async ownedByOtherProcess(
    entry: Pick<Entry, 'id' | 'managed' | 'pid' | 'executionId' | 't3Thread'>,
    session: Pick<AgentSession, 'processAuthority' | 'runtime'> | null
  ): Promise<boolean> {
    if (entry.managed || !entry.executionId) return false
    if (Boolean(entry.t3Thread) && session?.processAuthority === 'external')
      return true
    if (this.activeExecutionOwner(entry.executionId, entry.id)) return true
    if (!session) return false
    const boundPid = session.runtime?.pid ?? null
    const authority =
      session.processAuthority ?? session.runtime?.authority ?? null
    if (
      session.runtime?.machineId &&
      session.runtime.machineId !== this.options.machineId
    )
      return true
    if (
      authority === 'projects' &&
      (boundPid === null || boundPid !== entry.pid)
    )
      return true
    if (
      boundPid !== null &&
      boundPid !== entry.pid &&
      session.runtime?.machineId === this.options.machineId &&
      (await isProcessAlive(
        boundPid,
        (session.runtime as { pidStartTime?: string | null }).pidStartTime ??
          null
      ))
    )
      return true
    return false
  }

  /** Replays the journal against reality, then starts the loops. */
  async start() {
    const queuedEnvDir = this.queuedEnvDir()
    const files = await readdir(queuedEnvDir).catch(() => [])
    const retained = new Set(
      this.entries()
        .filter((entry) => entry.phase === 'queued')
        .map((entry) => this.queuedEnvName(entry.id))
    )
    if (this.launchRequests.size === 0)
      await Promise.all(
        files
          .filter((file) => !retained.has(file))
          .map((file) =>
            rm(join(queuedEnvDir, file), { force: true }).catch(() => undefined)
          )
      )
    for (const entry of this.entries()) {
      if (entry.phase === 'finalized') continue
      if (entry.phase === 'exited') void this.finalize(entry)
      else if (entry.phase === 'queued') continue
      else if (this.children.has(entry.id) || this.pendingExits.has(entry.id))
        continue
      else if (
        this.machineRestarted(entry) ||
        !(await this.isEntryAlive(entry, undefined, true)).alive
      )
        await this.markExited(entry, {
          cause: 'lost',
          detail: this.machineRestarted(entry)
            ? 'machine restarted'
            : 'process ended while the daemon was not running',
        })
    }
    const timing = this.timing
    const every = (ms: number, work: () => Promise<void>) =>
      this.timers.push(
        setInterval(() => {
          void work().catch((error) =>
            this.options.log(`loop failed: ${String(error)}`)
          )
        }, ms)
      )
    every(timing.pollMs, async () => {
      await this.sampleLogActivity()
      await this.poll()
    })
    every(timing.scanMs, () => this.scan())
    every(timing.heartbeatMs, () =>
      queueHeartbeats(
        this.entries().filter(
          (entry) =>
            !this.stoppingEntries.has(entry.id) &&
            !this.liveEvidence.has(entry.id)
        ),
        this.options.outbox,
        (entry) => this.scheduleUsageCapture(entry),
        ++this.heartbeatTicks,
        () => this.machineHeartbeat(),
        this.options.mirrored
      )
    )
    every(timing.admissionMs, () => this.admitQueued())
    every(1000, () => this.options.outbox.flush())
    // The start run below is the first orphan check; keep scan from repeating it.
    this.lastOrphanReconcileAt = this.now()
    await this.scan()
    await this.reconcileOrphanedSessions()
  }

  /**
   * Reconciles server-live executions bound to this machine whose processes are
   * already gone and absent from the local journal/PID registry (for example
   * after both process and daemon died and state was lost).
   */
  private async reconcileOrphanedSessions() {
    if (this.stopped) return
    const credential = await readMachineCredential(this.options.homeDir)
    if (!credential || credential.machineId !== this.options.machineId) return
    const sessions = await this.options
      .api()
      ?.openSessionsOnMachine?.(this.options.machineId, credential.credential)
      .catch(() => null)
    if (!sessions?.length || this.stopped) return
    const now = this.now()
    for (const session of sessions) {
      if (this.stopped) return
      if (session.provider === 't3' || session.provider === 'rex') continue
      const tracked = this.byExecution(session.id)
      if (tracked) {
        await this.followParent(tracked, session)
        continue
      }
      const pidStartTime = session.pidStartTime
      const pid =
        typeof session.pid === 'number' &&
        Number.isInteger(session.pid) &&
        session.pid > 0
          ? session.pid
          : null
      const authority = session.authority
      if (pid !== null) {
        if (await isProcessAlive(pid, pidStartTime)) {
          if (authority !== 'projects') {
            const liveStartTime =
              pidStartTime ?? (await processStartTime(pid).catch(() => null))
            if (liveStartTime) {
              await this.register(
                {
                  pid,
                  startTime: liveStartTime,
                  nativeRef: session.nativeRef ?? '',
                  cwd: '',
                  executionId: session.id,
                  ...(session.parentId
                    ? { parentExecutionId: session.parentId }
                    : {}),
                  ...(session.briefId ? { briefId: session.briefId } : {}),
                },
                { fromScan: true }
              )
            }
          }
          continue
        }
      } else {
        if (
          session.status !== 'starting' &&
          session.status !== 'running' &&
          session.status !== 'connected'
        )
          continue
        const refTs = Date.parse(
          session.heartbeatAt ?? session.updatedAt ?? session.startedAt ?? ''
        )
        if (!Number.isFinite(refTs) || now - refTs < 60_000) continue
      }
      await this.recoverLostEntry({
        id: `lost:${session.id}`,
        pid,
        startTime: pidStartTime,
        executionId: session.id,
        parentExecutionId: session.parentId ?? null,
        briefId: session.briefId ?? null,
        nativeRef: session.nativeRef ?? null,
        cwd: '',
        detail:
          pid === null
            ? 'process binding had no live PID after daemon restart'
            : 'process ended while the daemon was not running',
      })
    }
  }

  private async recoverLostEntry(input: {
    id: string
    pid: number | null
    startTime: string | null
    executionId: string
    parentExecutionId: string | null
    briefId: string | null
    nativeRef: string | null
    cwd: string
    configDir?: string
    detail: string
  }) {
    if (this.stopped || this.state.entries[input.id]) return
    const entry: Entry = {
      id: input.id,
      managed: false,
      phase: 'running',
      pid: input.pid,
      startTime: input.startTime,
      executionId: input.executionId,
      parentExecutionId: input.parentExecutionId,
      briefId: input.briefId,
      nativeRef: input.nativeRef,
      cwd: input.cwd,
      ...(input.configDir ? { configDir: input.configDir } : {}),
      registeredAt: this.now(),
      spawnedAt: null,
      baseline: null,
      launch: null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: null,
      finalizedAt: null,
    }
    await this.record({ type: 'watch.registered', id: input.id, entry })
    await this.markExited(entry, { cause: 'lost', detail: input.detail })
  }

  /** True when the machine booted after the process started, so no process survived. */
  private machineRestarted(entry: Entry) {
    const bootedAt =
      this.options.bootedAt ?? this.now() - Math.round(uptime() * 1000)
    return (entry.spawnedAt ?? entry.registeredAt) < bootedAt
  }

  /** The Execution a registered process belongs to; the observer links by it. */
  executionOf(pid: number, startTime: string): string | null {
    return (
      this.entries().find(
        (entry) =>
          entry.pid === pid &&
          entry.startTime === startTime &&
          entry.executionId !== null
      )?.executionId ??
      this.pidExecutionAliases.get(`pid:${pid}:${startTime}`) ??
      null
    )
  }

  /** The T3 thread id a registered process belongs to, if known. */
  threadOf(pid: number, startTime: string): string | null {
    return (
      this.entries().find(
        (entry) =>
          entry.pid === pid &&
          entry.startTime === startTime &&
          Boolean(entry.threadRef)
      )?.threadRef ?? null
    )
  }

  /** Runs the liveness poll and the registry scan now; dead unheld processes end as lost. */
  async sweepNow() {
    await this.poll()
    await this.scan()
  }

  stop() {
    this.stopped = true
    for (const timer of this.timers) clearInterval(timer)
    this.timers.length = 0
    for (const state of this.stoppingEntries.values()) {
      if (state.timer) clearTimeout(state.timer)
    }
    this.stoppingEntries.clear()
    this.pendingExits.clear()
    this.leftoverStopped.clear()
    this.trackedDescendants.clear()
    this.seenDescendantPids.clear()
    this.envChecked.clear()
    this.liveEvidence.clear()
    this.lastActivityAt.clear()
    this.lastModelSuccessAt.clear()
    this.lastLogStat.clear()
    this.lastActivityStat.clear()
    this.pollingQuota.clear()
    for (const runner of this.taps.values()) {
      void runner.close({ endClass: 'killed', at: this.now() })
    }
    this.taps.clear()
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer)
      waiter.resolve(null)
    }
    this.waiters = []
  }

  private async machineHeartbeat() {
    if (!this.options.machine) return
    const headroom = await this.headroom().catch(() => undefined)
    const entries = this.entries()
    await this.options.machine
      ?.tick(
        entries
          .filter((entry) => entry.phase === 'running')
          .map((entry) => entry.id),
        entries.filter((entry) => entry.phase === 'queued').length,
        true,
        headroom && {
          workers: headroom.workers,
          maxWorkers: headroom.maxWorkers,
        }
      )
      .catch((error) =>
        this.options.log(
          error instanceof Error ? error.message : 'Machine heartbeat failed.'
        )
      )
  }

  // --- registration -------------------------------------------------------

  async register(
    params: WatchRegisterParams,
    options: { fromScan?: boolean } = {}
  ) {
    const fromScan = options.fromScan ?? false
    const id = `pid:${params.pid}:${params.startTime}`
    let existingLiveByExec = params.executionId
      ? this.activeExecutionOwner(params.executionId, id)
      : undefined
    // If a resumed process took over an observed execution whose previous PID
    // already exited before poll() noticed, retire the dead entry locally so
    // the live resumed PID owns heartbeats and exit tracking.
    if (
      existingLiveByExec &&
      !existingLiveByExec.managed &&
      existingLiveByExec.pid !== null &&
      (existingLiveByExec.pid !== params.pid ||
        existingLiveByExec.startTime !== params.startTime) &&
      !(await isProcessAlive(
        existingLiveByExec.pid,
        existingLiveByExec.startTime
      ))
    ) {
      const dead = existingLiveByExec
      this.bound.delete(dead.id)
      this.scanOnlyEntries.delete(dead.id)
      await this.record({
        type: 'process.finalized',
        id: dead.id,
        patch: {
          phase: 'finalized',
          finalizedAt: this.now(),
        },
      })
      if (dead.pid) await removePidEntry(this.options.homeDir, dead.pid)
      existingLiveByExec = undefined
    }
    const managedByPid = this.entries().find(
      (entry) =>
        entry.managed &&
        (entry.phase === 'running' || entry.phase === 'queued') &&
        entry.pid === params.pid &&
        entry.startTime === params.startTime
    )

    // Never create a duplicate `pid:...` entry for a worker that is already tracked
    // (managed `exec:<id>` or attached under another PID such as a tmux pane shell).
    const dedupTarget = existingLiveByExec ?? managedByPid
    if (dedupTarget) {
      if (params.executionId && params.executionId === dedupTarget.executionId)
        this.pidExecutionAliases.set(id, params.executionId)
      const sameExecution =
        !params.executionId || params.executionId === dedupTarget.executionId
      if (!sameExecution) return
      const sameProcess =
        dedupTarget.pid === params.pid &&
        dedupTarget.startTime === params.startTime
      // For a managed worker, a short-lived child PID must not overwrite the
      // managed process's metadata or create a duplicate entry.
      if (dedupTarget.managed && !sameProcess) return
      const isT3 = Boolean(
        params.t3Thread ||
        dedupTarget.t3Thread ||
        params.threadRef ||
        dedupTarget.threadRef
      )
      let resolvedThreadRef = params.threadRef ?? dedupTarget.threadRef ?? null
      if (isT3 && !resolvedThreadRef && this.options.resolveT3Thread) {
        resolvedThreadRef = await this.options
          .resolveT3Thread(params.cwd)
          .catch(() => null)
      }
      const patch: Partial<Entry> = {}
      if (params.nativeRef && !dedupTarget.nativeRef)
        patch.nativeRef = params.nativeRef
      if (params.configDir && !dedupTarget.configDir)
        patch.configDir = params.configDir
      if (isT3 && !dedupTarget.t3Thread) patch.t3Thread = true
      if (resolvedThreadRef && !dedupTarget.threadRef)
        patch.threadRef = resolvedThreadRef
      if (Object.keys(patch).length > 0)
        await this.record({
          type: 'watch.registered',
          id: dedupTarget.id,
          patch,
        })
      const latest = this.state.entries[dedupTarget.id] ?? dedupTarget
      if (latest.executionId && !latest.managed) {
        if (!this.bound.has(latest.id)) await this.ensureBinding(latest)
        else if (patch.t3Thread || patch.threadRef)
          await this.attachT3Binding(latest)
      }
      return
    }

    const known = this.state.entries[id]
    const isT3 = Boolean(
      params.t3Thread || known?.t3Thread || params.threadRef || known?.threadRef
    )
    let resolvedSession: AgentSessionStatus | null | undefined
    if (
      params.executionId &&
      (!known || known.executionId !== params.executionId)
    ) {
      resolvedSession =
        (await this.options.api()?.session(params.executionId)) ?? null
      if (
        resolvedSession &&
        (resolvedSession.endedAt != null || resolvedSession.state === 'ended')
      )
        return
      if (
        await this.ownedByOtherProcess(
          {
            id,
            managed: false,
            pid: params.pid,
            executionId: params.executionId,
            t3Thread: isT3,
          },
          resolvedSession
        )
      )
        return
    }
    let resolvedThreadRef = params.threadRef ?? known?.threadRef ?? null
    if (isT3 && !resolvedThreadRef && this.options.resolveT3Thread) {
      resolvedThreadRef = await this.options
        .resolveT3Thread(params.cwd)
        .catch(() => null)
    }
    if (known) {
      // An in-process sub-agent or sub-session sharing a root harness PID must never
      // overwrite the root session or flip it into a counted worker.
      const differentExecution = Boolean(
        params.executionId &&
        known.executionId &&
        params.executionId !== known.executionId
      )
      const differentNative = Boolean(
        params.nativeRef &&
        known.nativeRef &&
        params.nativeRef !== known.nativeRef
      )
      const childOfKnown = Boolean(
        params.parentExecutionId &&
        known.executionId &&
        params.parentExecutionId === known.executionId
      )
      if (childOfKnown) return
      let replacingEndedRoot = false
      if (differentExecution) {
        if (known.managed || params.parentExecutionId) return
        const previous = await this.options
          .api()
          ?.session(known.executionId!)
          .catch(() => null)
        if (
          !previous ||
          (previous.endedAt == null && previous.state !== 'ended')
        )
          return
        replacingEndedRoot = true
      } else if (differentNative) {
        return
      }

      const canUpgradeFromScan = !fromScan && this.scanOnlyEntries.has(id)
      if (!fromScan) this.scanOnlyEntries.delete(id)

      const patch: Partial<Entry> = {}
      if (params.executionId && (!known.executionId || replacingEndedRoot))
        patch.executionId = params.executionId
      if (canUpgradeFromScan) {
        if (params.parentExecutionId && !known.parentExecutionId)
          patch.parentExecutionId = params.parentExecutionId
        if (params.briefId && !known.briefId) patch.briefId = params.briefId
      }
      if (params.nativeRef && (!known.nativeRef || replacingEndedRoot))
        patch.nativeRef = params.nativeRef
      if (params.configDir && params.configDir !== known.configDir)
        patch.configDir = params.configDir
      if (isT3 && !known.t3Thread) patch.t3Thread = true
      if (resolvedThreadRef && !known.threadRef)
        patch.threadRef = resolvedThreadRef
      if (replacingEndedRoot) {
        this.bound.delete(id)
        this.finishReplacedUsage({ ...known })
      }
      if (Object.keys(patch).length > 0)
        await this.record({ type: 'watch.registered', id, patch })
      const latest = this.state.entries[id] ?? known
      if (latest.executionId) {
        if (!this.bound.has(latest.id))
          await this.ensureBinding(latest, resolvedSession)
        else if (patch.t3Thread || patch.threadRef)
          await this.attachT3Binding(latest)
      }
      return
    }
    const baseline = await captureBaseline(params.cwd)
    if (fromScan) this.scanOnlyEntries.add(id)
    const entry: Entry = {
      id,
      managed: false,
      phase: 'running',
      pid: params.pid,
      startTime: params.startTime,
      executionId: params.executionId ?? null,
      parentExecutionId: params.parentExecutionId ?? null,
      briefId: params.briefId ?? null,
      nativeRef: params.nativeRef,
      ...(isT3 ? { t3Thread: true } : {}),
      ...(resolvedThreadRef ? { threadRef: resolvedThreadRef } : {}),
      cwd: params.cwd,
      ...(params.configDir ? { configDir: params.configDir } : {}),
      registeredAt: this.now(),
      spawnedAt: null,
      baseline,
      launch: null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: null,
      finalizedAt: null,
    }
    await this.record({ type: 'watch.registered', id, entry })
    await this.markSharedTree(entry)
    await this.ensureBinding(entry, resolvedSession)
  }

  private async attachT3Binding(entry: Entry) {
    if (!entry.executionId || !entry.t3Thread) return
    const executionId = entry.executionId
    await this.options.outbox.enqueue(
      `ru:${executionId}:t3-attach`,
      executionId,
      {
        kind: 'runtime-update',
        body: {
          provider: 't3',
          machineId: this.options.machineId,
          pid: entry.pid,
          ...(entry.threadRef ? { threadRef: entry.threadRef } : {}),
        },
      }
    )
  }

  /** Creates the observed binding and marks the process running (once). */
  private async ensureBinding(
    entry: Entry,
    knownSession?: AgentSessionStatus | null
  ) {
    if (!entry.executionId || this.bound.has(entry.id)) return
    this.bound.add(entry.id)
    const executionId = entry.executionId
    const session =
      knownSession !== undefined
        ? knownSession
        : await this.options.api()?.session(executionId)
    const status = session?.processStatus ?? null
    const { outbox } = this.options
    if (!session || status === null || status === undefined)
      await outbox.enqueue(`bind:${executionId}`, executionId, {
        kind: 'bind',
        body: {
          provider: entry.t3Thread ? 't3' : '876-daemon',
          authority: 'observed',
          pid: entry.pid,
          ...(entry.startTime ? { pidStartTime: entry.startTime } : {}),
          machineId: this.options.machineId,
          ...(entry.threadRef ? { threadRef: entry.threadRef } : {}),
        },
      })
    else if (
      entry.t3Thread &&
      (session.runtime?.provider !== 't3' ||
        (entry.threadRef &&
          (session.runtime?.threadRef ?? null) !== entry.threadRef) ||
        (entry.pid && (session.runtime?.pid ?? null) !== entry.pid))
    )
      await this.attachT3Binding(entry)
    else if (
      !entry.managed &&
      (session.processAuthority ?? session.runtime?.authority) !== 'projects'
    ) {
      const rt = session.runtime as
        | (NonNullable<AgentSession['runtime']> & {
            pidStartTime?: string | null
          })
        | null
        | undefined
      const needsSync =
        !rt ||
        rt.provider === 'local' ||
        (entry.pid !== null && (rt.pid ?? null) !== entry.pid) ||
        (entry.startTime !== null &&
          (rt.pidStartTime ?? null) !== entry.startTime) ||
        (this.options.machineId &&
          (rt.machineId ?? null) !== this.options.machineId)
      if (needsSync) {
        await outbox.enqueue(
          `ru:${executionId}:bind-sync:${entry.pid ?? 'none'}:${entry.startTime ?? ''}`,
          executionId,
          {
            kind: 'runtime-update',
            body: {
              provider: entry.t3Thread ? 't3' : '876-daemon',
              machineId: this.options.machineId,
              ...(entry.pid !== null ? { pid: entry.pid } : {}),
              ...(entry.startTime !== null
                ? { pidStartTime: entry.startTime }
                : {}),
              heartbeat: true,
            },
          }
        )
      }
    }
    // `connected` comes from the child itself and is never overwritten.
    if (
      !session ||
      status === null ||
      status === undefined ||
      status === 'pending' ||
      status === 'starting'
    )
      await outbox.enqueue(`ru:${executionId}:running`, executionId, {
        kind: 'runtime-update',
        body: { runtimeStatus: 'running' },
      })
  }

  private async markSharedTree(entry: Entry) {
    const root = entry.baseline?.root
    if (!root) return
    for (const other of this.entries()) {
      if (other.id === entry.id || other.phase !== 'running') continue
      if (entry.executionId && other.executionId === entry.executionId) continue
      if (
        entry.pid !== null &&
        entry.startTime !== null &&
        other.pid === entry.pid &&
        other.startTime === entry.startTime
      )
        continue
      if (other.baseline?.root === root)
        for (const target of [entry, other])
          if (!target.sharedTree)
            await this.record({
              type: 'watch.registered',
              id: target.id,
              patch: { sharedTree: true },
            })
    }
  }

  // --- managed launches ---------------------------------------------------

  private queuedEnvDir() {
    return join(this.options.paths.dir, 'queued-env')
  }

  private queuedEnvName(id: string) {
    return createHash('sha256').update(id).digest('hex') + '.json'
  }

  private queuedEnvPath(id: string) {
    return join(this.queuedEnvDir(), this.queuedEnvName(id))
  }

  private async saveQueuedEnv(id: string, env: Record<string, string>) {
    const file = this.queuedEnvPath(id)
    const temp = `${file}.${randomUUID()}.tmp`
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    try {
      await writeFile(temp, JSON.stringify(env), {
        mode: 0o600,
        flag: 'wx',
        flush: true,
      })
      await rename(temp, file)
    } finally {
      await rm(temp, { force: true })
    }
  }

  private async removeQueuedEnv(id: string) {
    await rm(this.queuedEnvPath(id), { force: true }).catch((error) =>
      this.options.log(
        `could not remove queued launch environment: ${String(error)}`
      )
    )
  }

  async launch(params: LaunchParams, tapRuntime?: LaunchTapRuntime) {
    const inFlight = this.launchRequests.get(params.executionId)
    if (inFlight) return inFlight
    const request = this.requestLaunch(params, tapRuntime)
    this.launchRequests.set(params.executionId, request)
    try {
      return await request
    } finally {
      this.launchRequests.delete(params.executionId)
    }
  }

  private async requestLaunch(
    params: LaunchParams,
    tapRuntime?: LaunchTapRuntime
  ) {
    await this.options.machine?.tick(
      this.entries()
        .filter((entry) => entry.phase === 'running')
        .map((entry) => entry.id),
      this.entries().filter((entry) => entry.phase === 'queued').length
    )
    if (this.options.machine?.isDraining)
      throw new Error(
        'Machine is draining; new managed launches are refused. Use eight76 fleet drain <machine> --off to resume admission.'
      )
    const existing = this.byExecution(params.executionId)
    if (existing && !this.retrying.delete(params.executionId)) {
      const existingReason =
        existing.phase === 'queued'
          ? this.queuedReason.get(existing.id)
          : undefined
      const existingAdmission =
        existing.phase === 'queued'
          ? this.queuedAdmission.get(existing.id)
          : existing.phase === 'running'
            ? this.admittedSnapshot()
            : undefined
      return {
        accepted: true,
        state: existing.phase,
        warnings: [],
        ...(existingReason ? { queuedReason: existingReason } : {}),
        ...(existingAdmission ? { admission: existingAdmission } : {}),
      }
    }
    const id = `exec:${params.executionId}`
    const installEnv = configFolderEnv(
      tapRuntime?.installEnv ?? params.env
    )
    const harnessVersion =
      tapRuntime?.harnessVersion !== undefined
        ? tapRuntime.harnessVersion
        : (params.tap?.harnessVersion ?? undefined)
    const entry: Entry = {
      id,
      managed: true,
      phase: 'queued',
      pid: null,
      startTime: null,
      executionId: params.executionId,
      parentExecutionId: params.parentExecutionId ?? null,
      briefId: params.briefId ?? null,
      nativeRef: null,
      cwd: params.cwd,
      startupAttempts: [
        ...(existing?.startupAttempts ?? []),
        `${params.route ?? params.harness ?? 'unknown'} (${params.usageAccount ?? params.account ?? 'unknown'})`,
      ],
      registeredAt: this.now(),
      spawnedAt: null,
      baseline: null,
      launch: {
        runId: params.runId ?? null,
        command: params.command,
        maxRuntimeMs: params.maxRuntimeMs ?? null,
        after: params.after ?? [],
        join: params.join === true,
        minMemoryMb: params.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB,
        route: params.route ?? null,
        harness: params.harness ?? null,
        model: params.model ?? null,
        account: params.account ?? null,
        usageAccount: params.usageAccount ?? null,
        accountRef: params.accountRef ?? null,
        ...(Object.keys(installEnv).length > 0 ? { installEnv } : {}),
        ...(harnessVersion !== undefined ? { harnessVersion } : {}),
        reportPath: params.reportPath ?? null,
        goalRequested: params.goalRequested ?? false,
        ...(params.tap ? { tap: params.tap } : {}),
      },
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: null,
      finalizedAt: null,
    }
    await this.saveQueuedEnv(id, params.env)
    if (tapRuntime) this.launchTapRuntime.set(id, tapRuntime)
    await this.record({ type: 'launch.requested', id, entry })
    await this.refreshMaxWorkers()
    const queued = this.entries().filter(
      (other) =>
        other.phase === 'queued' && other.launch && !this.spawning.has(other.id)
    )
    const round = await this.boardRound(queued, new Map())
    for (const other of queued) {
      if (other.id === entry.id || !other.executionId) continue
      if (round?.verdict(other.executionId).kind === 'granted') {
        await this.admitEntry(other, undefined, round)
      }
    }
    await this.admitEntry(entry, undefined, round)
    const current = this.state.entries[id]!
    const queuedReason =
      current.phase === 'queued' ? this.queuedReason.get(id) : undefined
    const admission: LaunchAdmission | undefined =
      current.phase === 'queued'
        ? (this.queuedAdmission.get(id) ?? {
            machineId: this.options.machineId,
            ...(this.options.machineLabel
              ? { machineLabel: this.options.machineLabel }
              : {}),
            decision: 'queued',
            reasonCode: queuedReason ? localReasonCode(queuedReason) : null,
            reason: queuedReason ?? null,
            queuePosition: this.queuePositionOf(id),
          })
        : current.phase === 'running'
          ? await this.admittedWithWarnings(current)
          : undefined
    return {
      accepted: true,
      state: current.phase,
      warnings: current.sharedTree ? [SHARED_TREE_WARNING(current.cwd)] : [],
      ...(queuedReason ? { queuedReason } : {}),
      ...(admission ? { admission } : {}),
    }
  }

  /** Called only after an owned startup attempt has exited. */
  /** Queues a runtime update that is retried until Projects accepts it. */
  async queueRuntimeUpdate(executionId: string, key: string, body: object) {
    await this.options.outbox.enqueue(key, executionId, {
      kind: 'runtime-update',
      body,
    })
    void this.options.outbox.flush()
  }

  async prepareRetry(executionId: string) {
    const entry = this.byExecution(executionId)
    if (!entry?.managed || entry.phase !== 'exited')
      throw new Error('Startup attempt is still running.')
    if (entry.pid) await removePidEntry(this.options.homeDir, entry.pid)
    this.children.delete(entry.id)
    this.intents.delete(entry.id)
    this.clearStop(entry.id)
    this.pendingExits.delete(entry.id)
    this.leftoverStopped.delete(entry.id)
    this.trackedDescendants.delete(entry.id)
    this.seenDescendantPids.delete(entry.id)
    this.envChecked.delete(entry.id)
    this.connected.delete(entry.id)
    this.modelRecorded.delete(entry.id)
    this.pollingStartup.delete(entry.id)
    this.pollingSession.delete(entry.id)
    this.pollingQuota.delete(entry.id)
    this.liveEvidence.delete(entry.id)
    this.lastActivityAt.delete(entry.id)
    this.lastModelSuccessAt.delete(entry.id)
    this.lastLogStat.delete(entry.id)
    this.lastActivityStat.delete(entry.id)
    this.endedRemoteDeps.delete(executionId)
    this.queuedReason.delete(entry.id)
    this.queuedAdmission.delete(entry.id)
    this.sawHarnessEvent.delete(entry.id)
    this.worked.delete(entry.id)
    this.finalizing.delete(entry.id)
    this.retrying.add(executionId)
    await writeFile(runLogPath(this.options.paths.runs, executionId), '', {
      mode: 0o600,
    })
  }

  private isRunningWorker(entry: Entry): boolean {
    return (
      entry.phase === 'running' &&
      isWorker(entry) &&
      entry.pid !== null &&
      !this.machineRestarted(entry) &&
      !(entry.executionId && this.endedRemoteDeps.has(entry.executionId))
    )
  }

  private async deadWorkerEntries(): Promise<Set<Entry>> {
    const candidates = this.entries().filter((entry) =>
      this.isRunningWorker(entry)
    )
    const missingLeaders = (
      await Promise.all(
        candidates.map(async (entry) =>
          (await isProcessAlive(entry.pid!, entry.startTime)) ? null : entry
        )
      )
    ).filter((entry) => entry !== null)
    if (!missingLeaders.length) return new Set()
    const table = await this.readProcessTable()
    const dead = await Promise.all(
      missingLeaders.map(async (entry) =>
        (await this.isEntryAlive(entry, table)).alive ? null : entry
      )
    )
    return new Set(dead.filter((entry) => entry !== null))
  }

  /** Include new running entries even if they appeared during the liveness check. */
  private runningWorkerCount(dead: ReadonlySet<Entry>, external = 0): number {
    const seenExec = new Set<string>()
    const seenPid = new Set<string>()
    let count = 0
    for (const entry of this.entries()) {
      if (!this.isRunningWorker(entry) || dead.has(entry)) continue
      const execKey = entry.executionId
      const pidKey =
        entry.pid !== null && entry.startTime !== null
          ? `${entry.pid}:${entry.startTime}`
          : null
      if ((execKey && seenExec.has(execKey)) || (pidKey && seenPid.has(pidKey)))
        continue
      if (execKey) seenExec.add(execKey)
      if (pidKey) seenPid.add(pidKey)
      count += 1
    }
    return count + Math.max(0, external)
  }

  private queuePositionOf(entryId: string): number {
    const queued = this.entries()
      .filter((other) => other.phase === 'queued')
      .sort(
        (a, b) => a.registeredAt - b.registeredAt || a.id.localeCompare(b.id)
      )
    const index = queued.findIndex((other) => other.id === entryId)
    return index >= 0 ? index + 1 : queued.length + 1
  }

  private admittedSnapshot(
    numbers?: LaunchAdmissionNumbers,
    parentExecutionId?: string | null
  ): LaunchAdmission {
    const warnings = numbers
      ? capacityWarnings({
          workers: numbers.workers ?? null,
          maxWorkers: numbers.maxWorkers ?? null,
          orchestratorQueued: parentExecutionId
            ? numbers.orchestratorQueued
            : 0,
          machineLabel: this.options.machineLabel,
        })
      : []
    return {
      machineId: this.options.machineId,
      ...(this.options.machineLabel
        ? { machineLabel: this.options.machineLabel }
        : {}),
      decision: 'admitted',
      reasonCode: null,
      reason: null,
      ...(numbers ? { numbers } : {}),
      ...(warnings.length ? { warnings } : {}),
    }
  }

  /** The admitted snapshot of a worker that just started, with any capacity warnings. */
  private async admittedWithWarnings(entry: Entry): Promise<LaunchAdmission> {
    try {
      const [availableMb, deadWorkers, pressure] = await Promise.all([
        availableMemoryMb(this.options.readMeminfo),
        this.deadWorkerEntries(),
        memoryPressure(this.options.readPressure),
        this.refreshMaxWorkers(),
      ])
      // The new worker is not one of the others the slot limit counts.
      const numbers = this.buildCapacityNumbers({
        availableMb,
        requiredMb: entry.launch?.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB,
        dead: new Set([...deadWorkers, entry]),
        pressure,
        parentExecutionId: entry.parentExecutionId,
        exceptEntryId: entry.id,
      })
      return this.admittedSnapshot(numbers, entry.parentExecutionId)
    } catch {
      return this.admittedSnapshot()
    }
  }

  private buildCapacityNumbers(input: {
    availableMb: number
    requiredMb: number
    dead: ReadonlySet<Entry>
    pressure: number
    parentExecutionId: string | null
    exceptEntryId?: string
  }): LaunchAdmissionNumbers {
    const queuedEntries = this.entries().filter(
      (other) => other.phase === 'queued'
    )
    const orchestratorQueued = input.parentExecutionId
      ? queuedEntries.filter(
          (other) =>
            other.id !== input.exceptEntryId &&
            other.parentExecutionId === input.parentExecutionId
        ).length
      : 0
    return {
      availableMb: input.availableMb,
      requiredMb: input.requiredMb,
      ...this.workerHeadroom(input.dead, input.exceptEntryId),
      pressure: input.pressure,
      queuedCount: queuedEntries.length,
      ...(input.parentExecutionId ? { orchestratorQueued } : {}),
    }
  }

  private workerHeadroom(dead: ReadonlySet<Entry>, exceptEntryId = '') {
    return {
      workers:
        this.runningWorkerCount(dead, this.options.externalWorkers?.() ?? 0) +
        this.reservedSpawns(exceptEntryId).length,
      maxWorkers: this.maxWorkers ?? null,
    }
  }

  private reservedMemoryMb(exceptId?: string) {
    let reserved = 0
    const now = this.now()
    for (const [id, reservation] of this.warmWorkers) {
      const entry = this.state.entries[id]
      if (now >= reservation.until || !entry || !this.isRunningWorker(entry)) {
        this.warmWorkers.delete(id)
        continue
      }
      if (id !== exceptId && !this.spawning.has(id)) reserved += reservation.mb
    }
    for (const id of this.spawning) {
      if (id !== exceptId)
        reserved +=
          this.state.entries[id]?.launch?.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB
    }
    return reserved
  }

  private capacityHold(numbers: LaunchAdmissionNumbers, exceptId?: string) {
    return workerAdmissionHold({
      availableMb: numbers.availableMb ?? 0,
      requiredMb: numbers.requiredMb ?? DEFAULT_MIN_MEMORY_MB,
      reservedMb: this.reservedMemoryMb(exceptId),
      workers: numbers.workers ?? 0,
      maxWorkers: numbers.maxWorkers ?? null,
      pressure: numbers.pressure ?? 0,
    })
  }

  /**
   * Read-only admission preview for `delegate --dry-run`: evaluates draining,
   * dependencies and machine capacity without creating an entry, posting to the
   * board, or spawning.
   */
  async previewAdmission(params: {
    parentExecutionId?: string
    minMemoryMb?: number
    after?: string[]
  }): Promise<LaunchAdmission> {
    await this.refreshMaxWorkers()
    const [availableMb, deadWorkers, pressure] = await Promise.all([
      availableMemoryMb(this.options.readMeminfo),
      this.deadWorkerEntries(),
      memoryPressure(this.options.readPressure),
    ])
    const numbers = this.buildCapacityNumbers({
      availableMb,
      requiredMb: params.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB,
      dead: deadWorkers,
      pressure,
      parentExecutionId: params.parentExecutionId ?? null,
    })
    const base = {
      machineId: this.options.machineId,
      ...(this.options.machineLabel
        ? { machineLabel: this.options.machineLabel }
        : {}),
      numbers,
    }
    if (this.options.machine?.isDraining) {
      return {
        ...base,
        decision: 'rejected',
        reasonCode: 'MACHINE_DRAINING',
        reason: 'Machine is draining; new managed launches are refused.',
      }
    }
    const queuePosition = (numbers.queuedCount ?? 0) + 1
    if (params.after?.length) {
      const waitingDeps: string[] = []
      const remoteIds = params.after.filter((id) => !this.byExecution(id))
      const remote = remoteIds.length
        ? await this.resolveRemoteDependencies(remoteIds)
        : new Map<string, DepLookup>()
      for (const depId of params.after) {
        const local = this.byExecution(depId)
        if (local) {
          if (!isTerminal(local)) waitingDeps.push(depId)
          continue
        }
        const status = remote.get(depId)
        if (status?.state === 'terminal') continue
        if (status?.state === 'not_found') {
          return {
            ...base,
            decision: 'rejected',
            reasonCode: 'DEPENDENCY_PENDING',
            reason: `Dependency ${depId} does not exist: ${status.reason}`,
          }
        }
        waitingDeps.push(
          status?.state === 'running'
            ? depId
            : `${depId} (cannot read from server: ${status?.reason ?? 'Projects API unreachable'})`
        )
      }
      if (waitingDeps.length > 0) {
        return {
          ...base,
          decision: 'queued',
          reasonCode: 'DEPENDENCY_PENDING',
          reason: `waiting for ${waitingDeps.join(', ')}`,
          queuePosition,
        }
      }
    }
    const hold = this.capacityHold(numbers)
    if (hold) {
      return {
        ...base,
        decision: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reason: hold,
        queuePosition,
      }
    }
    return this.admittedSnapshot(numbers, params.parentExecutionId)
  }

  private async setQueuedReason(
    entry: Entry,
    reason: string,
    admission?: LaunchAdmission
  ) {
    if (entry.launch?.accountRef)
      this.options.onLaunchWaiting?.(entry.launch.accountRef)
    if (admission) this.queuedAdmission.set(entry.id, admission)
    if (this.queuedReason.get(entry.id) === reason) return
    this.queuedReason.set(entry.id, reason)
    await this.record({
      type: 'launch.queued',
      id: entry.id,
      message: reason,
    })
  }

  private clearDependencyTimers(entryId: string) {
    const prefix = `${entryId}\0`
    for (const key of this.depUnreadableSince.keys())
      if (key.startsWith(prefix)) this.depUnreadableSince.delete(key)
  }

  private reservedSpawns(exceptId: string): Entry[] {
    return [...this.spawning]
      .map((id) => this.state.entries[id])
      .filter((entry) => entry?.phase === 'queued' && entry.id !== exceptId)
  }

  private evaluateDependencies(
    entry: Entry,
    remoteStatuses: ReadonlyMap<string, DepLookup>
  ):
    | { status: 'ready' }
    | { status: 'wait'; reason: string }
    | { status: 'fail'; reason: string } {
    const now = this.now()
    const waitingParts: string[] = []
    for (const depId of entry.launch!.after) {
      const key = `${entry.id}\0${depId}`
      const local = this.byExecution(depId)
      if (local) {
        this.depUnreadableSince.delete(key)
        if (!isTerminal(local)) waitingParts.push(depId)
        continue
      }
      const remote = remoteStatuses.get(depId)
      if (remote?.state === 'terminal') {
        this.depUnreadableSince.delete(key)
        continue
      }
      if (remote?.state === 'running') {
        this.depUnreadableSince.delete(key)
        waitingParts.push(depId)
        continue
      }
      if (remote?.state === 'not_found') {
        this.depUnreadableSince.delete(key)
        return {
          status: 'fail',
          reason: `Dependency ${depId} does not exist: ${remote.reason}`,
        }
      }
      const reason = remote?.reason ?? 'Projects API unreachable'
      const since = this.depUnreadableSince.get(key) ?? now
      this.depUnreadableSince.set(key, since)
      if (now - since >= this.timing.dependencyUnreadableMs) {
        this.depUnreadableSince.delete(key)
        return {
          status: 'fail',
          reason: `Dependency ${depId} remained unreadable for ${Math.round(this.timing.dependencyUnreadableMs / 1000)}s: ${reason}`,
        }
      }
      waitingParts.push(`${depId} (cannot read from server: ${reason})`)
    }
    if (waitingParts.length > 0)
      return {
        status: 'wait',
        reason: `waiting for ${waitingParts.join(', ')}`,
      }
    return { status: 'ready' }
  }

  async admitQueued() {
    if (this.stopped) return
    await this.refreshMaxWorkers()
    const queued = this.options.machine?.isDraining
      ? []
      : this.entries().filter(
          (entry) =>
            entry.phase === 'queued' &&
            entry.launch &&
            !this.spawning.has(entry.id)
        )
    if (queued.length === 0) {
      await this.renewBoardLeases()
      return
    }
    // Deduplicate and resolve all remote --after dependencies once in parallel
    // without holding any admission lock across network I/O.
    const remoteIds = new Set<string>()
    for (const entry of queued)
      for (const depId of entry.launch!.after)
        if (!this.byExecution(depId)) remoteIds.add(depId)
    const prefetched = await this.resolveRemoteDependencies([...remoteIds])
    if (this.stopped || this.options.machine?.isDraining) return
    const round = await this.boardRound(queued, prefetched)
    for (const entry of queued) {
      if (this.stopped || this.options.machine?.isDraining) return
      if (entry.phase !== 'queued' || !entry.launch) continue
      await this.admitEntry(entry, prefetched, round)
    }
  }

  async admissionContext() {
    await this.refreshMaxWorkers()
    const [availableMb, dead, pressure] = await Promise.all([
      availableMemoryMb(this.options.readMeminfo),
      this.deadWorkerEntries(),
      memoryPressure(this.options.readPressure),
    ])
    const live: {
      key: string
      pid?: number | null
      startTime?: string | null
    }[] = this.entries()
      .filter(
        (entry) =>
          entry.managed &&
          entry.executionId &&
          this.isRunningWorker(entry) &&
          !dead.has(entry)
      )
      .map((entry) => ({
        key: entry.executionId!,
        pid: entry.pid,
        startTime: entry.startTime,
      }))
    const known = new Set(live.map((entry) => entry.key))
    for (const worker of this.options.externalBoardWorkers?.() ?? []) {
      if (known.has(worker.key)) continue
      known.add(worker.key)
      // The board's schema is strict: send only its fields, never the
      // runtime's own entry, which carries more.
      live.push({
        key: worker.key,
        pid: worker.pid ?? null,
        startTime: worker.startTime ?? null,
      })
    }
    return {
      capacity: {
        maxWorkers: this.maxWorkers ?? 256,
        workers: this.workerHeadroom(dead).workers,
        availableMb: Math.max(0, availableMb - this.reservedMemoryMb()),
        pressure,
      },
      live,
    }
  }

  private async boardCapacityAndLive() {
    return this.admissionContext()
  }

  /** Renews board leases for live workers while the queue is empty or draining. */
  private async renewBoardLeases(): Promise<void> {
    const admission = this.options.admission
    if (!admission || this.renewingBoard) return
    const hasRunning =
      (this.options.externalWorkers?.() ?? 0) > 0 ||
      this.entries().some(
        (entry) =>
          entry.managed && entry.executionId && this.isRunningWorker(entry)
      )
    if (!hasRunning) return
    if (this.now() - this.lastBoardRenewAt < BOARD_RENEW_MS) return
    this.renewingBoard = true
    try {
      const { capacity, live } = await this.boardCapacityAndLive()
      if (live.length === 0 || this.stopped) return
      this.lastBoardRenewAt = this.now()
      await admission.renew({ capacity, live })
    } finally {
      this.renewingBoard = false
    }
  }

  /** Posts the queued launches to the shared board and takes one claim round; null when the server cannot answer. */
  private async boardRound(
    queued: readonly Entry[],
    remote: ReadonlyMap<string, DepLookup>
  ): Promise<AdmissionRound | null> {
    const admission = this.options.admission
    if (!admission) return null
    const launches: PostableLaunch[] = []
    const holds: {
      key: string
      code: 'DEPENDENCY_PENDING'
      detail: string
    }[] = []
    for (const entry of queued) {
      const launch = entry.launch
      if (!entry.executionId || !launch?.runId || !entry.briefId) continue
      launches.push({
        key: entry.executionId,
        runId: launch.runId,
        // An independent launch has no parent and queues under itself, so it
        // still takes a slot on the server's board.
        parentExecutionId: entry.parentExecutionId ?? entry.executionId,
        briefId: entry.briefId,
        memoryMb: launch.minMemoryMb,
        after: [...launch.after],
        join: launch.join === true,
        accountRef: launch.accountRef ?? null,
      })
      // A dependency not yet looked up is judged by admitEntry; judging it here would start its unreadable clock.
      const known = launch.after.every(
        (depId) => this.byExecution(depId) || remote.has(depId)
      )
      const deps = known ? this.evaluateDependencies(entry, remote) : null
      if (deps?.status === 'wait')
        holds.push({
          key: entry.executionId,
          code: 'DEPENDENCY_PENDING',
          detail: deps.reason,
        })
    }
    if (launches.length === 0) {
      await this.renewBoardLeases()
      return null
    }
    const { capacity, live } = await this.boardCapacityAndLive()
    return admission.round({
      launches,
      capacity,
      live,
      holds,
    })
  }

  /**
   * Resolves when the launch for `executionId` has started, ended, or the wait
   * runs out. The daemon holds the wait; the caller makes no model turn.
   */
  waitAdmitted(
    executionId: string,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<AdmissionWaitResult> {
    const current = () => this.admissionState(executionId)
    const now = current()
    if (now.state !== 'queued' || timeoutMs <= 0 || signal?.aborted)
      return Promise.resolve(now)
    return new Promise((resolve) => {
      const waiter = {
        executionId,
        resolve: (result: AdmissionWaitResult) => {
          clearTimeout(timer)
          signal?.removeEventListener('abort', onAbort)
          this.admissionWaiters = this.admissionWaiters.filter(
            (item) => item !== waiter
          )
          resolve(result)
        },
      }
      const onAbort = () => waiter.resolve(current())
      const timer = setTimeout(() => waiter.resolve(current()), timeoutMs)
      signal?.addEventListener('abort', onAbort, { once: true })
      this.admissionWaiters.push(waiter)
    })
  }

  private admissionState(executionId: string): AdmissionWaitResult {
    const entry = this.byExecution(executionId)
    if (!entry) return { state: 'unknown', reason: null }
    if (entry.phase === 'queued')
      return {
        state: 'queued',
        reason: this.queuedReason.get(entry.id) ?? null,
      }
    if (entry.phase === 'running') return { state: 'running', reason: null }
    return { state: 'ended', reason: entry.exit?.detail ?? null }
  }

  private notifyAdmission(entry: Entry) {
    if (!entry.executionId || this.admissionWaiters.length === 0) return
    const state = this.admissionState(entry.executionId)
    if (state.state === 'queued') return
    for (const waiter of [...this.admissionWaiters])
      if (waiter.executionId === entry.executionId) waiter.resolve(state)
  }

  /** The machine's own refusal of a reservation puts the request back in line. */
  private async declineGrant(entry: Entry, reason: string) {
    const leaseId = this.serverLeases.get(entry.id)
    if (!leaseId || !entry.executionId) return
    this.serverLeases.delete(entry.id)
    await this.options.admission?.release(
      entry.executionId,
      leaseId,
      localReasonCode(reason) ?? 'MACHINE_AT_CAPACITY',
      reason
    )
  }

  private async admitEntry(
    entry: Entry,
    prefetchedRemote?: ReadonlyMap<string, DepLookup>,
    round: AdmissionRound | null = null
  ) {
    if (this.stopped || this.options.machine?.isDraining) return
    if (entry.phase !== 'queued' || !entry.launch) return
    if (this.spawning.has(entry.id)) return
    if (this.admittingEntries.has(entry.id)) {
      this.admitEntryAgain.add(entry.id)
      return
    }
    this.admittingEntries.add(entry.id)
    try {
      let usePrefetched = prefetchedRemote
      do {
        this.admitEntryAgain.delete(entry.id)
        if (this.stopped || this.options.machine?.isDraining) return
        if (entry.phase !== 'queued' || !entry.launch) return
        const missingRemote = entry.launch.after.filter(
          (depId) => !this.byExecution(depId) && !usePrefetched?.has(depId)
        )
        const remote =
          missingRemote.length > 0
            ? new Map<string, DepLookup>([
                ...(usePrefetched ?? []),
                ...(await this.resolveRemoteDependencies(missingRemote)),
              ])
            : (usePrefetched ?? new Map<string, DepLookup>())
        usePrefetched = undefined
        if (this.stopped || this.options.machine?.isDraining) return
        if (entry.phase !== 'queued' || !entry.launch) return

        const deps = this.evaluateDependencies(entry, remote)
        if (deps.status === 'fail') {
          await this.markExited(entry, {
            cause: 'dependency-failed',
            detail: deps.reason,
          })
          return
        }
        if (deps.status === 'wait') {
          await this.setQueuedReason(entry, deps.reason, {
            machineId: this.options.machineId,
            ...(this.options.machineLabel
              ? { machineLabel: this.options.machineLabel }
              : {}),
            decision: 'queued',
            reasonCode: 'DEPENDENCY_PENDING',
            reason: deps.reason,
            queuePosition: this.queuePositionOf(entry.id),
          })
          continue
        }

        const verdict = (round ?? NO_ROUND).verdict(entry.executionId ?? '')
        if (verdict.kind === 'ended') {
          await this.cancel(
            entry.executionId!,
            `Execution request ${verdict.state}`
          )
          return
        }
        if (verdict.kind === 'wait') {
          const [availableMb, deadWorkers, pressure] = await Promise.all([
            availableMemoryMb(this.options.readMeminfo),
            this.deadWorkerEntries(),
            memoryPressure(this.options.readPressure),
          ])
          const numbers = this.buildCapacityNumbers({
            availableMb,
            requiredMb: entry.launch.minMemoryMb,
            dead: deadWorkers,
            pressure,
            parentExecutionId: entry.parentExecutionId,
            exceptEntryId: entry.id,
          })
          const boardPos =
            round?.position?.(entry.executionId ?? '') ??
            this.queuePositionOf(entry.id)
          await this.setQueuedReason(
            entry,
            `${verdict.code}: ${verdict.detail}`,
            {
              machineId: this.options.machineId,
              ...(this.options.machineLabel
                ? { machineLabel: this.options.machineLabel }
                : {}),
              decision: 'queued',
              reasonCode: verdict.code,
              reason: verdict.detail,
              queuePosition: boardPos,
              numbers,
            }
          )
          continue
        }
        if (verdict.kind === 'granted')
          this.serverLeases.set(entry.id, verdict.leaseId)

        if (this.stopped || this.options.machine?.isDraining) return
        if (entry.phase !== 'queued' || !entry.launch) return

        if (entry.executionId) {
          const session = await this.options
            .api()
            ?.session(entry.executionId)
            .catch(() => null)
          if (this.stopped || this.options.machine?.isDraining) return
          if (entry.phase !== 'queued' || !entry.launch) return
          if (session) {
            await this.followParent(entry, session)
            const cancelReason = serverCancellationReason(session)
            if (
              cancelReason ||
              session.endedAt != null ||
              session.state === 'ended'
            ) {
              await this.cancel(
                entry.executionId,
                cancelReason ?? 'Execution already ended on server'
              )
              return
            }
          }
        }

        // Refresh at the last safe point, even when the board granted a slot.
        const [availableMb, deadWorkers, pressure] = await Promise.all([
          availableMemoryMb(this.options.readMeminfo),
          this.deadWorkerEntries(),
          memoryPressure(this.options.readPressure),
          this.refreshMaxWorkers(),
        ])
        // Check state and dependencies again before reserving the spawn without yielding.
        if (this.stopped || this.options.machine?.isDraining) return
        if (entry.phase !== 'queued' || !entry.launch) return
        if (this.spawning.has(entry.id)) return
        const recheckDeps = this.evaluateDependencies(entry, remote)
        if (recheckDeps.status !== 'ready') {
          if (recheckDeps.status === 'fail') {
            await this.markExited(entry, {
              cause: 'dependency-failed',
              detail: recheckDeps.reason,
            })
            return
          }
          await this.setQueuedReason(entry, recheckDeps.reason)
          continue
        }
        const numbers = this.buildCapacityNumbers({
          availableMb,
          requiredMb: entry.launch.minMemoryMb,
          dead: deadWorkers,
          pressure,
          parentExecutionId: entry.parentExecutionId,
          exceptEntryId: entry.id,
        })
        const hold = this.capacityHold(numbers, entry.id)
        if (hold) {
          await this.declineGrant(entry, hold)
          await this.setQueuedReason(entry, hold, {
            machineId: this.options.machineId,
            machineLabel: this.options.machineLabel,
            decision: 'queued',
            reasonCode: 'MACHINE_AT_CAPACITY',
            reason: hold,
            queuePosition: this.queuePositionOf(entry.id),
            numbers,
          })
          continue
        }
        const lowMemory = lowMemoryWarning({
          availableMb: numbers.availableMb ?? availableMb,
          requiredMb: entry.launch.minMemoryMb,
          reservedMb: this.reservedMemoryMb(entry.id),
        })
        if (lowMemory) this.options.log(`${entry.id}: ${lowMemory}`)
        const reservedMb = entry.launch.minMemoryMb
        this.spawning.add(entry.id)
        try {
          await this.spawn(entry)
          if (this.isRunningWorker(this.state.entries[entry.id] ?? entry)) {
            this.warmWorkers.set(entry.id, {
              mb: reservedMb,
              until: this.now() + WORKER_MEMORY_WARMUP_MS,
            })
          }
        } finally {
          this.spawning.delete(entry.id)
        }
        await this.acknowledgeGrant(entry)
        return
      } while (
        this.admitEntryAgain.has(entry.id) &&
        !this.stopped &&
        !this.options.machine?.isDraining &&
        entry.phase === 'queued'
      )
    } finally {
      this.admittingEntries.delete(entry.id)
      this.admitEntryAgain.delete(entry.id)
    }
  }

  /** The reservation is acknowledged only once the process has really started. */
  private async acknowledgeGrant(entry: Entry) {
    const leaseId = this.serverLeases.get(entry.id)
    if (!leaseId || !entry.executionId) return
    if (entry.phase !== 'running' || entry.pid === null) {
      // The launch did not start (the machine's checks refused it, or it died): back in line.
      if (entry.phase === 'queued')
        await this.declineGrant(entry, 'the machine declined to start it')
      return
    }
    const acknowledged = await this.options.admission?.acknowledge(
      entry.executionId,
      leaseId,
      'running',
      { pid: entry.pid, startTime: entry.startTime ?? '' }
    )
    if (acknowledged === false) {
      this.serverLeases.delete(entry.id)
      this.options.log(
        `warning: the server no longer held ${entry.executionId}'s reservation when it started`
      )
    }
  }

  /** Looks up one remote dependency Execution, sharing in-flight requests and caching terminal IDs. */
  private lookupRemoteDependency(depId: string): Promise<DepLookup> {
    if (this.endedRemoteDeps.has(depId))
      return Promise.resolve({ state: 'terminal' })
    const inFlight = this.depInFlight.get(depId)
    if (inFlight) return inFlight
    const promise = (async (): Promise<DepLookup> => {
      const api = this.options.api()
      if (!api)
        return {
          state: 'unreadable',
          reason: 'Projects API is not configured',
        }
      if (api.sessionLookup) {
        try {
          const result = await api.sessionLookup(depId)
          if (result.status === 'found') {
            if (isRemoteSessionTerminal(result.session)) {
              this.rememberEndedRemoteDep(depId)
              return { state: 'terminal' }
            }
            return { state: 'running' }
          }
          if (result.status === 'not_found')
            return { state: 'not_found', reason: result.reason }
          return { state: 'unreadable', reason: result.reason }
        } catch (error) {
          return {
            state: 'unreadable',
            reason:
              error instanceof Error && error.message
                ? error.message
                : String(error),
          }
        }
      }
      try {
        const session = await api.session(depId)
        if (!session)
          return {
            state: 'unreadable',
            reason: 'could not read dependency from server',
          }
        if (isRemoteSessionTerminal(session)) {
          this.rememberEndedRemoteDep(depId)
          return { state: 'terminal' }
        }
        return { state: 'running' }
      } catch (error) {
        const err = error as {
          code?: string
          status?: number
          notFound?: boolean
          message?: string
        }
        const message =
          err?.message ||
          (error instanceof Error ? error.message : String(error))
        if (
          err?.notFound === true ||
          err?.status === 404 ||
          err?.code === 'agent-sessions/not-found' ||
          err?.code === 'projects/not-found'
        )
          return { state: 'not_found', reason: message }
        return { state: 'unreadable', reason: message }
      }
    })().finally(() => {
      this.depInFlight.delete(depId)
    })
    this.depInFlight.set(depId, promise)
    return promise
  }

  private rememberEndedRemoteDep(depId: string) {
    if (this.endedRemoteDeps.size >= 10_000) {
      const oldest = this.endedRemoteDeps.values().next().value
      if (oldest) this.endedRemoteDeps.delete(oldest)
    }
    this.endedRemoteDeps.add(depId)
  }

  /** Resolves all unique remote dependency IDs concurrently. */
  private async resolveRemoteDependencies(
    ids: readonly string[]
  ): Promise<Map<string, DepLookup>> {
    const unique = [...new Set(ids)].filter((id) => !this.byExecution(id))
    const entries = await Promise.all(
      unique.map(async (id): Promise<[string, DepLookup]> => [
        id,
        await this.lookupRemoteDependency(id),
      ])
    )
    return new Map(entries)
  }

  /** How many workers run on this machine against its limit, and the memory left for the next one. */
  async headroom() {
    const [, deadWorkers, memory] = await Promise.all([
      this.refreshMaxWorkers(),
      this.deadWorkerEntries(),
      availableMemoryMb(this.options.readMeminfo).then((availableMb) => ({
        availableMb,
        memorySampledAt: Math.floor(this.now() / 1000),
      })),
    ])
    return {
      ...this.workerHeadroom(deadWorkers),
      ...memory,
    }
  }

  private async spawn(entry: Entry) {
    if (
      this.stopped ||
      this.options.machine?.isDraining ||
      entry.phase !== 'queued' ||
      !entry.launch
    )
      return
    const launch = entry.launch
    const baseline = await captureBaseline(entry.cwd)
    if (
      this.stopped ||
      this.options.machine?.isDraining ||
      entry.phase !== 'queued'
    )
      return
    try {
      await pruneRunLogs(this.options.paths.runs)
      const rawEnv = await readFile(this.queuedEnvPath(entry.id), 'utf8').catch(
        (error: NodeJS.ErrnoException) => {
          // Queues from older daemons never saved the environment.
          if (error.code === 'ENOENT' && !entry.briefId) return '{}'
          throw error
        }
      )
      const env = JSON.parse(rawEnv) as Record<string, string>
      if (
        this.stopped ||
        this.options.machine?.isDraining ||
        entry.phase !== 'queued'
      )
        return
      const childEnv: Record<string, string> = {
        ...(this.options.paths.dir && !env?.PROJECTS_DAEMON_DIR
          ? { PROJECTS_DAEMON_DIR: this.options.paths.dir }
          : {}),
        ...(env ?? {}),
      }
      if (this.options.guardBinDir && childEnv.EIGHT76_GUARD !== 'off')
        childEnv.PATH = guardedPath(
          childEnv.PATH ?? process.env.PATH ?? '',
          this.options.guardBinDir
        )
      const reportFileBefore = await reportFileState(
        entry.cwd,
        launch.reportPath
      )
      const child = await spawnManaged({
        command: launch.command,
        cwd: entry.cwd,
        env: childEnv,
        logFile: runLogPath(this.options.paths.runs, entry.executionId!),
        ...(this.options.workerScopes
          ? {
              scope: {
                unit: entry.executionId!,
                memoryMaxMb: this.options.workerMemoryMaxMb ?? null,
              },
            }
          : {}),
      })
      if (this.stopped || entry.phase !== 'queued') {
        terminateGroup(child.pid, this.timing.killGraceMs)
        return
      }
      this.children.set(entry.id, child)
      this.queuedReason.delete(entry.id)
      this.queuedAdmission.delete(entry.id)
      this.clearDependencyTimers(entry.id)
      await this.options.outbox.enqueue(
        `ru:${entry.executionId}:starting:${child.pid}:${child.startTime}`,
        entry.executionId!,
        {
          kind: 'runtime-update',
          body: {
            runtimeStatus: 'starting',
            pid: child.pid,
            pidStartTime: child.startTime,
            machineId: this.options.machineId,
            ...(launch.harness
              ? { harness: harnessCatalogKey(launch.harness) }
              : {}),
            ...(launch.account ? { account: launch.account } : {}),
            ...(launch.accountRef ? { accountRef: launch.accountRef } : {}),
            ...(launch.model ? { model: launch.model } : {}),
          },
        }
      )
      const spawnedAt = this.now()
      this.recordActivity(entry.id, spawnedAt)
      await this.record({
        type: 'launch.spawned',
        id: entry.id,
        patch: {
          phase: 'running',
          pid: child.pid,
          startTime: child.startTime,
          spawnedAt,
          reportFileBefore,
          baseline,
          deadlineAt: launch.maxRuntimeMs
            ? spawnedAt + launch.maxRuntimeMs
            : null,
        },
      })
      await this.removeQueuedEnv(entry.id)
      this.notifyAdmission(entry)
      this.startTap(entry, childEnv)
      await this.markSharedTree(entry)
      void child.exited.then((exit) =>
        this.stopped ? undefined : this.handleChildExit(entry, exit)
      )
    } catch (error) {
      if (this.stopped || entry.phase !== 'queued') return
      await this.markExited(entry, {
        cause: 'exit',
        code: null,
        signal: null,
        known: true,
        detail:
          (error as NodeJS.ErrnoException).code === 'ENOENT' && entry.briefId
            ? 'Queued Brief launch environment is missing. Start a new attempt from the Brief.'
            : null,
      })
    }
  }

  private async handleChildExit(
    entry: Entry,
    exit: { code: number | null; signal: string | null }
  ) {
    if (
      this.stopped ||
      this.state.entries[entry.id] !== entry ||
      entry.phase === 'exited' ||
      entry.phase === 'finalized'
    )
      return
    const exitInfo = {
      cause: 'exit' as const,
      ...exit,
      known: true,
      leaderExitedAt: this.now(),
    }
    // Record leader exit before leaving `children` so `poll()` never races and drops exit status.
    this.pendingExits.set(entry.id, exitInfo)
    const table = await this.readProcessTable()
    const { alive, members } = await this.isEntryAlive(entry, table, true)
    const latest = this.state.entries[entry.id]
    if (
      this.stopped ||
      latest !== entry ||
      latest.phase === 'exited' ||
      latest.phase === 'finalized'
    )
      return
    this.children.delete(entry.id)
    if (alive) {
      const onlyHubLeftovers = this.areOnlyManagedHubLeftovers(
        latest,
        members,
        table
      )
      if (onlyHubLeftovers && !this.stoppingEntries.has(entry.id)) {
        this.options.log(
          `stopping managed worker agy --hub and its children for ${entry.id}: ${members
            .filter((proc) => proc.pid !== entry.pid)
            .map((proc) => `${proc.name}(${proc.pid})`)
            .join(', ')}`
        )
        await this.beginStop(latest)
      } else if (
        exit.signal !== null ||
        this.intents.has(entry.id) ||
        this.stoppingEntries.has(entry.id)
      ) {
        if (!this.stoppingEntries.has(entry.id)) await this.beginStop(latest)
        else await this.stopTick(latest, members, this.now(), table)
      }
      return
    }
    this.pendingExits.delete(entry.id)
    await this.markExited(latest, exitInfo)
  }

  private startTap(entry: Entry, env: Record<string, string> | undefined) {
    const tap = entry.launch?.tap
    if (!tap || !entry.executionId) return
    const executionId = entry.executionId
    const tapRuntime = this.launchTapRuntime.get(entry.id)
    const launchTap = createLaunchTap({
      executionId,
      entryId: entry.id,
      cwd: entry.cwd,
      ...(env ? { env } : {}),
      tap,
      ...(tapRuntime ? { tapRuntime } : {}),
      ...(this.options.tap?.registerObserver
        ? { defaultRegisterObserver: this.options.tap.registerObserver }
        : {}),
      ...(this.options.tap?.revokeObserverCredential
        ? {
            defaultRevokeObserverCredential:
              this.options.tap.revokeObserverCredential,
          }
        : {}),
      ...(this.options.tap?.observerTokens
        ? { observerTokens: this.options.tap.observerTokens }
        : {}),
      ...(this.options.tap?.handleHook
        ? { handleHook: this.options.tap.handleHook }
        : {}),
      homeDir: this.options.homeDir,
      file: runLogPath(this.options.paths.runs, executionId),
      outbox: this.options.outbox,
      now: () => this.now(),
      ...(this.options.tap?.pollMs !== undefined
        ? { pollMs: this.options.tap.pollMs }
        : {}),
      sink: {
        markObserverRefused: (reason) =>
          this.markObserverRefused(entry, reason),
        markObserverRegistered: async (observerId) => {
          this.observers.set(entry.id, observerId)
          await this.markObserverRegistered(entry)
        },
        onActivity: (atMs) => this.recordActivity(entry.id, atMs),
        onHarnessTotal: (tokens) => {
          this.usageCaptureState(entry.id).harnessTotalTokens = tokens
        },
        onUsage: (usage) => {
          this.usageCaptureState(entry.id).output.set(usage.id, usage)
        },
        onNativeRef: async (nativeRef) => {
          const current = this.state.entries[entry.id]
          if (current && !current.nativeRef)
            await this.record({
              type: 'watch.registered',
              id: entry.id,
              patch: { nativeRef },
            })
        },
        onQuotaExhausted: async ({ resetsAt }) => {
          if (
            !this.isCurrentRunning(entry) ||
            this.liveEvidence.has(entry.id) ||
            this.intents.has(entry.id)
          )
            return
          const now = this.now()
          const logPath = runLogPath(this.options.paths.runs, executionId)
          const { tail, sawEvent } = await this.startupTail(entry.id, logPath)
          const buckets = createBucketMap(
            readBucketOverrides(this.options.homeDir)
          )
          const harness = normalizeLaunchHarness(
            entry.launch?.harness ?? tap.harness
          )
          const model = entry.launch?.model ?? ''
          const fromLog = parseHarnessEnd({
            exitCode: null,
            signal: null,
            alive: true,
            tail,
            sawEvent,
            launch: {
              harness,
              account: entry.launch?.usageAccount,
              model,
            },
            now: Math.floor(now / 1000),
            buckets,
          })
          const bucket = fromLog.bucket ?? buckets.bucketOf(harness, model)
          const resolvedReset = fromLog.resetsAt ?? resetsAt
          const parsed: QuotaParse =
            fromLog.class === 'quota' && !isEight76RefusalLine(fromLog.evidence)
              ? fromLog
              : {
                  class: 'quota',
                  bucket,
                  ...(resolvedReset !== undefined
                    ? { resetsAt: resolvedReset }
                    : {}),
                  evidence: formatAccountQuotaDetail(
                    harness,
                    bucket,
                    resolvedReset
                  ),
                }
          await this.handleLiveQuotaOrAuth(entry, parsed, tail, now)
        },
        onModelTurnSucceeded: async (observedAt) => {
          this.recordActivity(entry.id, observedAt * 1000)
          const prevSuccess = this.lastModelSuccessAt.get(entry.id)
          if (prevSuccess === undefined || observedAt > prevSuccess) {
            this.lastModelSuccessAt.set(entry.id, observedAt)
          }
          await this.recordTurnQuota(entry, observedAt)
          await this.recordModelStarted(entry)
        },
      },
    })
    if (launchTap) this.taps.set(entry.id, launchTap)
  }

  private async stopTap(
    entry: Entry,
    exit: ExitRecord,
    outputTail: string | null,
    oomKilled: boolean
  ) {
    const runner = this.taps.get(entry.id)
    if (!runner) return
    this.taps.delete(entry.id)
    const { endClass } = endClassOf({
      exitCode: exit.known ? exit.code : null,
      signal: exit.signal,
      terminal: null,
      tail: outputTail ?? '',
      oomKilled,
    })
    await runner.close({ endClass, at: exit.at }).catch((error) => {
      this.options.log(
        `warning: tap stop failed for ${entry.id}: ${error instanceof Error ? error.message : String(error)}`
      )
    })
  }

  private async revokeObserver(entryId: string) {
    const observerId = this.observers.get(entryId)
    const tapRuntime = this.launchTapRuntime.get(entryId)
    this.observers.delete(entryId)
    this.launchTapRuntime.delete(entryId)
    if (!observerId) return
    const tokens =
      tapRuntime?.observerTokens ?? this.options.tap?.observerTokens
    const revoke =
      tapRuntime?.revokeObserverCredential ??
      this.options.tap?.revokeObserverCredential
    const credId = tokens ? (tokens.get(observerId)?.id ?? null) : observerId
    if (credId && revoke) {
      await revoke(credId).catch((error) => {
        this.options.log(
          `warning: observer credential revoke failed for ${entryId}: ${error instanceof Error ? error.message : String(error)}`
        )
      })
    }
    tokens?.forget(observerId)
    tapRuntime?.onObserverCleared?.()
  }

  async cancel(executionId: string, reason?: string) {
    const entry = this.byExecution(executionId)
    if (!entry || entry.phase === 'exited' || entry.phase === 'finalized')
      return false
    if (entry.phase === 'queued') {
      await this.markExited(
        entry,
        { cause: 'cancelled', detail: reason ?? null },
        { waitForFinalization: true }
      )
      return true
    }
    if (await this.isSharedService(entry)) {
      await this.endOnSharedService(entry, executionId, reason)
      return true
    }
    this.intents.set(entry.id, { cause: 'cancelled', detail: reason ?? null })
    await this.beginStop(entry)
    return true
  }

  /** Whether an observed session runs in a service that also hosts others. */
  private async isSharedService(entry: Entry) {
    if (entry.managed || !entry.pid) return false
    const process = (await this.readProcessTable()).get(entry.pid)
    return process !== undefined && isHarnessServiceHost(process)
  }

  /**
   * Ends a session but not the service it ran in. The entry stays, so the next
   * scan gives the process to the session that uses the service now.
   */
  private async endOnSharedService(
    entry: Entry,
    executionId: string,
    reason?: string
  ) {
    const { outbox } = this.options
    const detail = reason ?? 'Ended by request. Its service keeps running.'
    await outbox.enqueue(`end:${executionId}`, executionId, {
      kind: 'end-session',
      body: {
        outcome: 'canceled',
        summary: detail,
        endReason: 'canceled',
        endDetail: detail,
        changedPaths: [],
      },
    })
    await outbox.flush()
    this.options.log(`ended ${executionId} on shared service ${entry.id}`)
  }

  // --- watching -----------------------------------------------------------

  private async scan() {
    if (this.stopped || this.scanning) return
    this.options.onScan?.()
    this.scanning = true
    try {
      for (const registered of await scanPidRegistry(this.options.homeDir)) {
        if (registered.rexBlock) continue
        if (this.stopped) return
        const id = `pid:${registered.pid}:${registered.startTime}`
        const known = this.state.entries[id]
        if (known?.phase === 'finalized') continue
        let executionId = registered.executionId ?? null
        if (!executionId && registered.nativeSessionId) {
          const sessionState = await readState(
            this.options.homeDir,
            registered.nativeSessionId
          ).catch(() => null)
          if (sessionState?.sessionId) executionId = sessionState.sessionId
        }
        if (
          !known &&
          !(await isProcessAlive(registered.pid, registered.startTime))
        ) {
          if (executionId && !this.byExecution(executionId)) {
            const session = await this.options
              .api()
              ?.session(executionId)
              .catch(() => null)
            if (
              !session ||
              (session.endedAt == null && session.state !== 'ended')
            ) {
              await this.recoverLostEntry({
                id,
                pid: registered.pid,
                startTime: registered.startTime,
                executionId,
                parentExecutionId: session?.parentId ?? null,
                briefId: session?.briefId ?? null,
                nativeRef: registered.nativeRef ?? null,
                cwd: registered.cwd,
                configDir: registered.configDir,
                detail: 'process ended while the daemon was not running',
              })
              continue
            }
          }
          await removePidEntry(this.options.homeDir, registered.pid)
          continue
        }
        if (this.stopped) return
        await this.register(
          {
            pid: registered.pid,
            startTime: registered.startTime,
            nativeRef: registered.nativeRef,
            cwd: registered.cwd,
            ...(registered.configDir
              ? { configDir: registered.configDir }
              : {}),
            ...(executionId ? { executionId } : {}),
          },
          { fromScan: true }
        )
      }
      if (this.stopped) return
      await this.admitQueued()
      if (this.stopped) return
      if (
        this.now() - this.lastOrphanReconcileAt >=
        this.timing.orphanReconcileMs
      ) {
        this.lastOrphanReconcileAt = this.now()
        await this.reconcileOrphanedSessions()
        if (this.stopped) return
      }
      const cutoff = this.now() - this.timing.retainMs
      for (const entry of this.entries())
        if (entry.finalizedAt && entry.finalizedAt < cutoff)
          delete this.state.entries[entry.id]
      await this.options.journal.compactIfNeeded(this.state)
    } finally {
      this.scanning = false
    }
  }

  /** The live log tail without its cut first line, and whether the log ever showed a JSON event. */
  private async startupTail(id: string, logPath: string) {
    let tail = await readLogTail(logPath)
    const size = await stat(logPath).then(
      (s) => s.size,
      () => 0
    )
    if (size > LIVE_TAIL_CHARS) tail = dropPartialFirstLine(tail)
    if (
      !this.sawHarnessEvent.has(id) &&
      ((await logHeadHasEvent(logPath)) || textHasEvent(tail))
    )
      this.sawHarnessEvent.add(id)
    return { tail, sawEvent: this.sawHarnessEvent.has(id) }
  }

  private recordActivity(entryId: string, atMs: number = this.now()) {
    if (!Number.isFinite(atMs)) return
    const previous = this.lastActivityAt.get(entryId)
    if (previous === undefined || atMs > previous) {
      this.lastActivityAt.set(entryId, atMs)
    }
  }

  /**
   * Records activity from run-log growth. A process-table scan can make one
   * poll outlast a short inactivity limit, so the poll timer samples the log
   * without waiting for the poll itself.
   */
  private async sampleLogActivity() {
    if (this.stopped) return
    const now = this.now()
    for (const entry of this.entries()) {
      if (
        !entry.managed ||
        !entry.executionId ||
        !entry.pid ||
        !this.isCurrentRunning(entry) ||
        this.liveEvidence.has(entry.id) ||
        this.intents.has(entry.id)
      )
        continue
      const info = await stat(
        runLogPath(this.options.paths.runs, entry.executionId)
      ).catch(() => null)
      if (!info) continue
      const previous = this.lastActivityStat.get(entry.id)
      if (
        previous !== undefined &&
        previous.size === info.size &&
        previous.mtimeMs === info.mtimeMs
      )
        continue
      if (previous !== undefined || info.size > 0)
        this.recordActivity(entry.id, now)
      this.lastActivityStat.set(entry.id, {
        size: info.size,
        mtimeMs: info.mtimeMs,
      })
    }
  }

  private activityOf(entry: Entry): number {
    return (
      this.lastActivityAt.get(entry.id) ?? entry.spawnedAt ?? entry.registeredAt
    )
  }

  private async handleLiveQuotaOrAuth(
    entry: Entry,
    parsed: QuotaParse,
    tail: string,
    now: number,
    options: { recordRoute?: boolean } = {}
  ) {
    if (
      !this.isCurrentRunning(entry) ||
      this.liveEvidence.has(entry.id) ||
      this.intents.has(entry.id)
    )
      return
    const startup = now - (entry.spawnedAt ?? entry.registeredAt) <= 90_000
    this.liveEvidence.set(entry.id, { parsed, startup, detectedAt: now })
    const classification = classifyExit({
      exitCode: 1,
      signal: null,
      exitKnown: true,
      connected: this.connected.has(entry.id),
      observerRefused: Boolean(entry.observerRefused),
      diedDuringStartup: startup,
      managed: true,
      outputTail: tail,
      reportResult: null,
      maxRuntimeMs: entry.launch?.maxRuntimeMs ?? null,
      cause: 'exit',
      detail: null,
      now: Math.floor(now / 1000),
      ...(entry.launch?.harness
        ? {
            launch: {
              harness: entry.launch.harness,
              account: entry.launch.usageAccount,
              model: entry.launch.model ?? '',
            },
          }
        : {}),
      buckets: createBucketMap(readBucketOverrides(this.options.homeDir)),
    })
    classification.endReason = parsed.class === 'auth' ? 'auth' : 'usage-limit'
    classification.endClass = parsed.class === 'auth' ? 'auth' : 'quota'
    classification.outcome = 'failed'
    classification.endDetail = parsed.evidence
    if (parsed.class === 'quota') {
      classification.quota = {
        limitText: parsed.evidence,
        resetAt: parsed.resetsAt ?? null,
        ...(parsed.bucket ? { bucket: parsed.bucket } : {}),
        ...(parsed.windowKind
          ? {
              windowKind: parsed.windowKind,
              windowInferred: parsed.windowInferred ?? false,
            }
          : {}),
      }
    }
    if (options.recordRoute !== false) {
      await this.options
        .onStartupEvidence?.(entry, classification, tail)
        .catch((error) =>
          this.options.log(
            `live quota recording failed for ${entry.id}: ${String(error)}`
          )
        )
    }
    if (!this.isCurrentRunning(entry)) return
    await this.beginStop(entry)
  }

  private async checkEntryAccountQuota(
    entry: Entry,
    now: number,
    force = false
  ): Promise<boolean> {
    if (
      !entry.managed ||
      !this.options.checkAccountQuota ||
      !entry.launch?.harness ||
      !entry.launch.accountRef ||
      this.liveEvidence.has(entry.id) ||
      this.intents.has(entry.id)
    )
      return false
    if (!force) {
      const last = this.pollingQuota.get(entry.id) ?? 0
      if (now - last < this.timing.quotaPollMs) return false
    }
    this.pollingQuota.set(entry.id, now)
    const startedSec = Math.floor(
      (entry.spawnedAt ?? entry.registeredAt) / 1000
    )
    const sinceSec = Math.max(
      startedSec,
      this.lastModelSuccessAt.get(entry.id) ?? 0
    )
    const harness = normalizeLaunchHarness(entry.launch.harness)
    const result = await this.options
      .checkAccountQuota({
        harness,
        accountRef: entry.launch.accountRef,
        model: entry.launch.model ?? null,
        sinceSec,
      })
      .catch(() => null)
    if (!result?.exhausted || !this.isCurrentRunning(entry)) return false
    const buckets = createBucketMap(readBucketOverrides(this.options.homeDir))
    const bucket =
      result.bucket ?? buckets.bucketOf(harness, entry.launch.model)
    await this.handleLiveQuotaOrAuth(
      entry,
      {
        class: 'quota',
        bucket,
        ...(result.resetsAt !== null && result.resetsAt !== undefined
          ? { resetsAt: result.resetsAt }
          : {}),
        evidence:
          result.detail ??
          formatAccountQuotaDetail(
            entry.launch.harness,
            bucket,
            result.resetsAt
          ),
      },
      '',
      now,
      { recordRoute: false }
    )
    return true
  }

  /** Re-checks running managed workers after a fresh account quota snapshot lands. */
  async checkRunningWorkersQuota(): Promise<void> {
    if (this.stopped || !this.options.checkAccountQuota) return
    const now = this.now()
    for (const entry of this.entries()) {
      if (this.stopped) return
      if (!this.isCurrentRunning(entry)) continue
      await this.checkEntryAccountQuota(entry, now, true)
    }
  }

  private async poll() {
    if (this.stopped || this.polling) return
    this.polling = true
    try {
      const now = this.now()
      let cachedTable: ProcessTable | null = null
      const tableOf = async () =>
        (cachedTable ??= await this.readProcessTable())
      for (const entry of this.entries()) {
        if (this.stopped) return
        if (entry.phase === 'queued') await this.watchQueuedParent(entry, now)
        if (!this.isCurrentRunning(entry) || !entry.pid) continue
        if (
          entry.managed &&
          entry.executionId &&
          !this.liveEvidence.has(entry.id) &&
          !this.intents.has(entry.id)
        ) {
          const logPath = runLogPath(this.options.paths.runs, entry.executionId)
          const logInfo = await stat(logPath).catch(() => null)
          const prevLog = this.lastLogStat.get(entry.id)
          const logChanged =
            logInfo !== null &&
            (prevLog === undefined
              ? logInfo.size > 0
              : prevLog.size !== logInfo.size ||
                prevLog.mtimeMs !== logInfo.mtimeMs)
          const unchangedPolls = logInfo
            ? logChanged
              ? 0
              : (prevLog?.unchangedPolls ?? 0) + 1
            : 0
          if (logInfo) {
            this.lastLogStat.set(entry.id, {
              size: logInfo.size,
              mtimeMs: logInfo.mtimeMs,
              unchangedPolls,
            })
          }
          const inStartupWindow =
            now - (entry.spawnedAt ?? entry.registeredAt) <= 90_000
          const shouldParseHarnessLog =
            Boolean(entry.launch?.harness) &&
            (inStartupWindow || logChanged || unchangedPolls === 1)
          if (shouldParseHarnessLog && entry.launch?.harness) {
            const { tail, sawEvent } = await this.startupTail(entry.id, logPath)
            if (
              !this.isCurrentRunning(entry) ||
              this.liveEvidence.has(entry.id) ||
              this.intents.has(entry.id)
            )
              continue
            const parsed = parseHarnessEnd({
              exitCode: null,
              signal: null,
              alive: true,
              tail,
              sawEvent,
              launch: {
                harness: entry.launch.harness,
                account: entry.launch.usageAccount,
                model: entry.launch.model ?? '',
              },
              now: Math.floor(now / 1000),
              buckets: createBucketMap(
                readBucketOverrides(this.options.homeDir)
              ),
            })
            const liveHit =
              !isEight76RefusalLine(parsed.evidence) &&
              (inStartupWindow
                ? parsed.class === 'quota' || parsed.class === 'auth'
                : parsed.class === 'quota' && (sawEvent || unchangedPolls >= 1))
            if (liveHit) {
              await this.handleLiveQuotaOrAuth(entry, parsed, tail, now)
              continue
            }
            if (
              logChanged &&
              !this.taps.has(entry.id) &&
              parsed.class !== 'quota' &&
              parsed.class !== 'auth'
            ) {
              const lastLine = tail
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .at(-1)
              if (lastLine && !isTracingLine(lastLine)) {
                this.recordActivity(entry.id, now)
              }
            }
          } else if (logChanged && !this.taps.has(entry.id)) {
            this.recordActivity(entry.id, now)
          }
          if (await this.checkEntryAccountQuota(entry, now)) continue
        }
        const table = await tableOf()
        if (!this.isCurrentRunning(entry)) continue
        const hasChild = this.children.has(entry.id)
        const supervisedLeaderAlive =
          hasChild && (await isProcessAlive(entry.pid, entry.startTime))
        if (!this.isCurrentRunning(entry)) continue
        if (supervisedLeaderAlive) {
          const members = await this.liveMembers(entry, table)
          if (!this.isCurrentRunning(entry)) continue
          if (this.stoppingEntries.has(entry.id))
            await this.stopTick(entry, members, now, table)
        } else {
          // Check the whole group when no living supervised leader is known.
          const { alive, members } = await this.isEntryAlive(entry, table, true)
          if (!this.isCurrentRunning(entry)) continue
          let pending = this.pendingExits.get(entry.id)
          const callbackOwnsExit =
            hasChild &&
            pending?.cause === 'exit' &&
            'known' in pending &&
            pending.known === true
          if (callbackOwnsExit || (hasChild && alive)) {
            // The exit callback is in flight or descendants remain: the
            // callback owns the exit status, as for a supervised leader.
            if (this.stoppingEntries.has(entry.id))
              await this.stopTick(entry, members, now, table)
            if (!this.isCurrentRunning(entry)) continue
          } else {
            const missingExit =
              entry.managed &&
              !this.intents.has(entry.id) &&
              !this.liveEvidence.has(entry.id)
                ? {
                    cause: 'lost' as const,
                    detail:
                      'worker process disappeared before the daemon saw its exit status',
                  }
                : { cause: 'exit' as const, known: false }
            if (!alive) {
              if (hasChild && !pending) {
                // Allow one poll for the child callback to supply the real exit status.
                this.pendingExits.set(entry.id, {
                  ...missingExit,
                  leaderExitedAt: now,
                })
                continue
              }
              await this.markExited(entry, pending ?? missingExit)
              continue
            }
            if (!pending) {
              const leaderAlive =
                members.some(
                  (proc) =>
                    proc.pid === entry.pid &&
                    (entry.startTime === null ||
                      proc.startTime === entry.startTime)
                ) || (await isProcessAlive(entry.pid, entry.startTime))
              if (!this.isCurrentRunning(entry)) continue
              if (!leaderAlive) {
                pending = this.pendingExits.get(entry.id) ?? {
                  ...missingExit,
                  leaderExitedAt: now,
                }
                this.pendingExits.set(entry.id, pending)
              }
            }
            if (this.stoppingEntries.has(entry.id)) {
              if (this.leftoverStopped.has(entry.id))
                this.recordLeftoverProcesses(entry, members)
              await this.stopTick(entry, members, now, table)
            } else if (
              pending &&
              this.areOnlyManagedHubLeftovers(entry, members, table)
            ) {
              this.options.log(
                `stopping managed worker agy --hub and its children for ${entry.id}: ${members
                  .filter((proc) => proc.pid !== entry.pid)
                  .map((proc) => `${proc.name}(${proc.pid})`)
                  .join(', ')}`
              )
              await this.beginStop(entry)
            } else if (
              pending &&
              now - pending.leaderExitedAt >= this.timing.leftoverGraceMs
            ) {
              const stopped = this.recordLeftoverProcesses(entry, members)
              this.options.log(
                `stopping leftover processes for ${entry.id} after ${this.timing.leftoverGraceMs}ms grace period: ${formatLeftoverProcessesList(stopped)}`
              )
              await this.beginStop(entry)
            }
          }
        }
        if (!this.isCurrentRunning(entry)) continue
        if (
          entry.deadlineAt &&
          now >= entry.deadlineAt &&
          !this.intents.has(entry.id)
        ) {
          if (this.pendingExits.has(entry.id)) {
            if (!this.stoppingEntries.has(entry.id)) {
              const members = await this.liveMembers(entry, table, true)
              if (!this.isCurrentRunning(entry)) continue
              const stopped = this.recordLeftoverProcesses(entry, members)
              this.options.log(
                `stopping leftover processes for ${entry.id} at maxRuntimeMs: ${formatLeftoverProcessesList(stopped)}`
              )
              await this.beginStop(entry)
            }
          } else {
            this.intents.set(entry.id, { cause: 'max-runtime', detail: null })
            await this.beginStop(entry)
          }
        }
        if (!this.isCurrentRunning(entry)) continue
        if (entry.managed) {
          await this.watchStartup(entry, now)
          if (!this.isCurrentRunning(entry)) continue
        }
        if (isWorker(entry)) await this.watchWorkerSession(entry, now)
        if (!this.isCurrentRunning(entry)) continue
        if (
          entry.executionId &&
          entry.launch?.reportPath &&
          !entry.reportReadyAt
        )
          await this.watchReport(entry, now, table)
      }
    } finally {
      this.polling = false
    }
  }

  /**
   * Tells the parent the report is ready once its file has been unchanged for
   * the stable window and the process has no live children. Never earlier;
   * an exited process is handled when it is finalized.
   */
  private async watchReport(entry: Entry, now: number, table?: ProcessTable) {
    const path = entry.launch!.reportPath!
    const info = await stat(path).catch(() => null)
    if (!info) {
      this.reportWatch.delete(entry.id)
      return
    }
    const seen = this.reportWatch.get(entry.id)
    if (!seen || seen.mtimeMs !== info.mtimeMs || seen.size !== info.size) {
      this.recordActivity(entry.id, now)
      this.reportWatch.set(entry.id, {
        mtimeMs: info.mtimeMs,
        size: info.size,
        stableSince: now,
      })
      return
    }
    if (now - seen.stableSince < this.timing.reportStableMs) return
    const live = await this.liveMembers(entry, table)
    if (live.some((proc) => proc.pid !== entry.pid)) return
    await this.record({
      type: 'watch.registered',
      id: entry.id,
      patch: { reportReadyAt: now },
    })
    this.reportWatch.delete(entry.id)
    await this.options.outbox.enqueue(
      `ru:${entry.executionId}:report-ready`,
      entry.executionId!,
      {
        kind: 'runtime-update',
        body: { reportReady: { path, exited: false } },
      }
    )
  }

  private async hasWorked(entry: Entry): Promise<boolean> {
    const report = entry.launch?.reportPath
    if (
      report &&
      (await stat(report).then(
        () => true,
        () => false
      ))
    )
      return true
    if (!entry.baseline) return false
    const changes = await changesSince(entry.baseline).catch(() => null)
    return (changes?.paths.length ?? 0) > 0
  }

  /** Never kills: an unconfirmed start is journaled for a later notice. */
  private async watchStartup(entry: Entry, now: number) {
    if (this.connected.has(entry.id) || !entry.executionId) return
    const last = this.pollingStartup.get(entry.id) ?? 0
    if (now - last < this.timing.startupPollMs) return
    this.pollingStartup.set(entry.id, now)
    this.pollingSession.set(entry.id, now)
    const session = await this.options
      .api()
      ?.session(entry.executionId)
      .catch(() => null)
    if (session) {
      await this.followParent(entry, session)
      if (isRemoteSessionTerminal(session))
        this.rememberEndedRemoteDep(entry.executionId)
      const cancelReason = serverCancellationReason(session)
      if (cancelReason) {
        await this.cancel(entry.executionId, cancelReason)
        return
      }
    }
    const status = session?.processStatus
    if (status === 'connected' || status === 'running') {
      this.connected.add(entry.id)
      return
    }
    // A worker that edits files or writes its report is running even when it
    // never reached 876 (for example a harness reading the wrong MCP config).
    if (!this.worked.has(entry.id) && (await this.hasWorked(entry))) {
      this.worked.add(entry.id)
      this.recordActivity(entry.id, now)
      await this.options.outbox.enqueue(
        `ru:${entry.executionId}:working`,
        entry.executionId,
        { kind: 'runtime-update', body: { runtimeStatus: 'running' } }
      )
    }
    if (
      !entry.startupUnconfirmed &&
      !this.worked.has(entry.id) &&
      !this.sawHarnessEvent.has(entry.id) &&
      now - (entry.spawnedAt ?? now) >= this.timing.startupWindowMs
    ) {
      await this.record({
        type: 'startup.unconfirmed',
        id: entry.id,
        patch: { startupUnconfirmed: true },
      })
      if (entry.executionId) {
        await this.options.outbox.enqueue(
          `ru:${entry.executionId}:unconfirmed`,
          entry.executionId,
          {
            kind: 'runtime-update',
            body: { metadata: { startupUnconfirmed: true } },
          }
        )
      }
    }
  }

  /** Refreshes worker occupancy and stops managed workers explicitly cancelled by the server. */
  private async watchWorkerSession(entry: Entry, now: number) {
    if (
      !entry.executionId ||
      this.endedRemoteDeps.has(entry.executionId) ||
      this.intents.has(entry.id)
    )
      return
    const last = this.pollingSession.get(entry.id) ?? 0
    if (now - last < this.timing.sessionPollMs) return
    this.pollingSession.set(entry.id, now)
    const session = await this.options
      .api()
      ?.session(entry.executionId)
      .catch(() => null)
    if (!session || this.stopped) return
    await this.followParent(entry, session)
    const apiActivity = parseIsoMs(session.lastActivityAt)
    if (apiActivity) this.recordActivity(entry.id, apiActivity)
    if (isRemoteSessionTerminal(session))
      this.rememberEndedRemoteDep(entry.executionId)
    const cancelReason = serverCancellationReason(session)
    if (entry.managed && cancelReason) {
      await this.cancel(entry.executionId, cancelReason)
      return
    }
    if (
      entry.managed &&
      !this.liveEvidence.has(entry.id) &&
      !this.intents.has(entry.id) &&
      session.quotaWait
    ) {
      await this.handleLiveQuotaOrAuth(
        entry,
        {
          class: 'quota',
          evidence: session.quotaWait.detail ?? 'Account quota exhausted.',
        },
        '',
        now
      )
    }
  }

  private async recordModelStarted(entry: Entry): Promise<void> {
    if (!entry.launch?.harness || !entry.launch?.model) return
    const existing = this.modelRecorded.get(entry.id)
    if (existing) {
      await existing
      return
    }
    const rawAccount =
      entry.launch.usageAccount ??
      (entry.launch.account &&
      !entry.launch.account.startsWith('~') &&
      !entry.launch.account.startsWith('/')
        ? entry.launch.account
        : undefined)
    const writePromise = recordLaunchedHarnessModel({
      harness: entry.launch.harness as HarnessId,
      model: entry.launch.model,
      account: rawAccount ?? undefined,
      host: {
        ...hostEnvironmentFromProcess(),
        homeDir: this.options.homeDir,
      },
      installEnv: entry.launch.installEnv ?? {},
      harnessVersion:
        entry.launch.harnessVersion !== undefined
          ? entry.launch.harnessVersion
          : (entry.launch.tap?.harnessVersion ?? undefined),
    })
    this.modelRecorded.set(entry.id, writePromise)
    await writePromise
  }

  private async recordTurnQuota(
    entry: Entry,
    observedAt: number
  ): Promise<void> {
    await this.options
      .onModelTurnSucceeded?.(entry, observedAt)
      .catch((error) =>
        this.options.log(
          `Quota observation failed for ${entry.id}: ${String(error)}`
        )
      )
  }

  // --- exit and finalization ---------------------------------------------

  private async markExited(
    entry: Entry,
    exit: {
      cause: ExitCause
      code?: number | null
      signal?: string | null
      known?: boolean
      detail?: string | null
    },
    { waitForFinalization = false } = {}
  ) {
    const current = this.state.entries[entry.id]
    if (
      this.stopped ||
      (current !== undefined && current !== entry) ||
      entry.phase === 'exited' ||
      entry.phase === 'finalized'
    )
      return
    this.queuedReason.delete(entry.id)
    this.queuedAdmission.delete(entry.id)
    this.clearDependencyTimers(entry.id)
    this.scanOnlyEntries.delete(entry.id)
    this.clearStop(entry.id)
    this.pendingExits.delete(entry.id)
    const stoppedMap = this.leftoverStopped.get(entry.id)
    this.leftoverStopped.delete(entry.id)
    const leftoverProcessesStopped =
      stoppedMap && stoppedMap.size > 0 ? [...stoppedMap.values()] : undefined
    this.trackedDescendants.delete(entry.id)
    this.envChecked.delete(entry.id)
    const intent = this.intents.get(entry.id)
    const record: ExitRecord = {
      at: this.now(),
      code: exit.code ?? null,
      signal: exit.signal ?? null,
      known: exit.known ?? false,
      cause: exit.cause === 'exit' && intent ? intent.cause : exit.cause,
      detail: exit.detail ?? intent?.detail ?? null,
      ...(leftoverProcessesStopped ? { leftoverProcessesStopped } : {}),
    }
    const wasQueued = entry.phase === 'queued'
    await this.record({
      type: 'process.exited',
      id: entry.id,
      patch: { phase: 'exited', exit: record },
    })
    if (wasQueued) await this.removeQueuedEnv(entry.id)
    await discardWorkerPrompt(entry.launch?.command)
    this.notifyAdmission(entry)
    if (this.stopped) return
    void this.admitQueued()
    if (waitForFinalization) return this.finalize(entry)
    void this.finalize(entry).catch((error) =>
      this.options.log(`finalize ${entry.id} failed: ${String(error)}`)
    )
  }

  /**
   * Waits while the reports cannot be read, and with `mayComeLate` also for a
   * report that is on its way.
   */
  private async awaitWorkerReport(
    executionId: string,
    mayComeLate: boolean
  ): Promise<WorkerReportRead> {
    const deadline = this.now() + this.timing.reportWaitMs
    for (;;) {
      if (this.stopped) return { state: 'unreadable' }
      const read = await readWorkerReport(this.options.api(), executionId)
      if (
        read.state === 'filed' ||
        (read.state === 'none' && !mayComeLate) ||
        this.now() >= deadline
      )
        return read
      await sleep(this.timing.reportPollMs)
    }
  }

  private async finalize(entry: Entry) {
    const current = this.state.entries[entry.id]
    if (
      this.stopped ||
      (current !== undefined && current !== entry) ||
      this.finalizing.has(entry.id)
    )
      return
    this.finalizing.set(entry.id, entry)
    try {
      await this.finalizeEntry(entry)
    } finally {
      if (this.finalizing.get(entry.id) === entry)
        this.finalizing.delete(entry.id)
    }
  }

  private async finalizeEntry(entry: Entry) {
    const exit = entry.exit!
    const executionId = entry.executionId
    const api = this.options.api()
    const { outbox } = this.options
    const log = entry.managed
      ? runLogPath(this.options.paths.runs, executionId ?? entry.id)
      : null
    const outputTail = log ? await readLogTail(log) : null
    const earlyFailure =
      entry.launch?.harness &&
      exit.cause === 'exit' &&
      exit.at - (entry.spawnedAt ?? entry.registeredAt) <= 90_000
        ? parseHarnessEnd({
            exitCode: exit.code,
            signal: exit.signal,
            tail: outputTail ?? '',
            launch: {
              harness: entry.launch.harness,
              model: entry.launch.model ?? '',
            },
            now: Math.floor(exit.at / 1000),
          }).class !== 'none'
        : false
    const descendants = this.seenDescendantPids.get(entry.id)
    this.seenDescendantPids.delete(entry.id)
    // A build the kernel killed inside the worker usually takes the worker
    // down with a SIGTERM or an error exit, not its own SIGKILL.
    const oomKilled =
      entry.managed &&
      entry.pid &&
      exit.known &&
      (exit.signal !== null || (exit.code !== null && exit.code !== 0))
        ? await (this.options.oomKilled ?? kernelOomKilled)(
            {
              pids: [entry.pid, ...(descendants ?? [])],
              unit:
                this.options.workerScopes && entry.executionId
                  ? `${workerScopeUnit(entry.executionId)}.scope`
                  : null,
            },
            entry.spawnedAt ?? entry.registeredAt
          )
        : false
    await this.stopTap(entry, exit, outputTail, oomKilled)
    const endedAtOnce =
      entry.managed &&
      exit.cause === 'exit' &&
      exit.known &&
      exit.at - (entry.spawnedAt ?? entry.registeredAt) <
        this.timing.failedLaunchMs
    const cancelledBeforeSpawn =
      exit.cause === 'cancelled' &&
      entry.spawnedAt === null &&
      entry.pid === null
    const owesReport = isWorker(entry) && !cancelledBeforeSpawn
    const reportRead: WorkerReportRead =
      executionId && owesReport
        ? await this.awaitWorkerReport(
            executionId,
            !(
              earlyFailure ||
              // It filed its report before it exited, or never.
              endedAtOnce ||
              exit.cause === 'lost' ||
              this.liveEvidence.has(entry.id)
            )
          )
        : { state: 'none' }
    if (this.stopped) return
    const existingReport =
      reportRead.state === 'filed' ? reportRead.report : null
    // A stop that someone asked for needs no report to be understood.
    const reportsUnknown =
      reportRead.state === 'unreadable' &&
      (exit.cause === 'exit' || exit.cause === 'lost')
    const session = executionId
      ? ((await api?.wholeSession(executionId)) ?? null)
      : null
    const ownedElsewhere = await this.ownedByOtherProcess(entry, session)
    const writtenReport =
      executionId &&
      owesReport &&
      !existingReport &&
      entry.managed &&
      !ownedElsewhere
        ? await readWorkerFileReport({
            cwd: entry.cwd,
            reportPath: entry.launch?.reportPath,
            before: entry.reportFileBefore,
          })
        : null
    const fileReport =
      executionId && writtenReport
        ? workerFileReport(executionId, writtenReport, { reportsUnknown })
        : null
    const brief: BriefScope | null = entry.briefId
      ? ((await api?.briefScope(entry.briefId)) ?? null)
      : null
    const changes: Changes | null = entry.baseline
      ? await changesSince(entry.baseline).catch(() => null)
      : null
    const scope: ScopeCheck = checkScope(
      changes?.paths ?? [],
      brief?.scopePaths ?? [],
      brief?.forbiddenPaths ?? []
    )
    const reportReady =
      !cancelledBeforeSpawn && entry.launch?.reportPath && !entry.reportReadyAt
        ? await stat(entry.launch.reportPath).then(
            () => ({ path: entry.launch!.reportPath!, exited: true }),
            () => null
          )
        : null
    this.reportWatch.delete(entry.id)
    if (this.stopped) return
    const connected =
      this.connected.has(entry.id) ||
      existingReport !== null ||
      session?.processStatus === 'connected' ||
      session?.processStatus === 'running'
    let classification: ExitClassification = classifyExit({
      exitCode: exit.code,
      signal: exit.signal,
      exitKnown: exit.known,
      connected,
      observerRefused: Boolean(entry.observerRefused),
      diedDuringStartup:
        !this.sawHarnessEvent.has(entry.id) &&
        exit.at - (entry.spawnedAt ?? entry.registeredAt) <=
          this.timing.startupWindowMs &&
        ((exit.code !== null && exit.code !== 0) || exit.signal !== null),
      managed: entry.managed,
      worked:
        this.worked.has(entry.id) ||
        (changes?.paths.length ?? 0) > 0 ||
        reportReady !== null ||
        fileReport !== null ||
        entry.reportReadyAt !== null ||
        (exit.known &&
          exit.code === 0 &&
          exit.at - (entry.spawnedAt ?? entry.registeredAt) >=
            this.timing.startupWindowMs),
      noWork:
        !connected &&
        !this.observers.has(entry.id) &&
        !this.worked.has(entry.id) &&
        (changes?.paths.length ?? 0) === 0 &&
        reportReady === null &&
        !entry.reportReadyAt &&
        !session?.lastActivityAt &&
        !session?.currentTask,
      outputTail: outputTail ?? '',
      reportResult: existingReport?.result ?? fileReport?.result ?? null,
      maxRuntimeMs: entry.launch?.maxRuntimeMs ?? null,
      cause: exit.cause,
      detail: exit.detail,
      oomKilled,
      now: Math.floor(this.now() / 1000),
      ...(entry.launch?.harness
        ? {
            launch: {
              harness: entry.launch.harness,
              account: entry.launch.usageAccount,
              model: entry.launch.model ?? '',
            },
          }
        : {}),
      buckets: createBucketMap(readBucketOverrides(this.options.homeDir)),
    })
    if (fileReport && classification.outcome === 'handed_off')
      classification.endDetail =
        'The worker ended early and left a report file for a partial handoff.'
    const liveEvidence = this.liveEvidence.get(entry.id)?.parsed
    if (
      liveEvidence &&
      (liveEvidence.class === 'quota' || liveEvidence.class === 'auth') &&
      !existingReport &&
      exit.cause === 'exit'
    ) {
      classification.endReason =
        liveEvidence.class === 'auth' ? 'auth' : 'usage-limit'
      classification.endClass = liveEvidence.class === 'auth' ? 'auth' : 'quota'
      classification.outcome = 'failed'
      classification.endDetail = liveEvidence.evidence
      if (liveEvidence.class === 'quota')
        classification.quota = {
          limitText: liveEvidence.evidence,
          resetAt: liveEvidence.resetsAt ?? null,
          bucket: liveEvidence.bucket,
          windowKind: liveEvidence.windowKind,
          windowInferred: liveEvidence.windowInferred,
        }
    }
    if (
      entry.launch?.tap &&
      classification.endClass === 'crash' &&
      classification.endReason !== 'lost' &&
      classification.endReason !== 'no-work' &&
      !classification.modelError
    ) {
      classification.endDetail = exit.signal
        ? `Ended by ${exit.signal}.`
        : exit.code === null
          ? 'The worker process failed to start.'
          : `Exited with code ${exit.code}.`
    }
    if (
      endedAtOnce &&
      !existingReport &&
      !fileReport &&
      !reportReady &&
      !entry.reportReadyAt
    ) {
      classification.outcome = 'failed'
      classification.runtimeStatus = 'startup_failed'
      if (classification.endClass === 'ok') classification.endClass = 'crash'
      // A cause that says what to fix stays, with its evidence: it also
      // drives retries and waits.
      if (
        classification.endReason !== 'auth' &&
        classification.endReason !== 'usage-limit' &&
        classification.endReason !== 'oom' &&
        !classification.modelError
      ) {
        classification.endReason = 'startup-failed'
        classification.endDetail =
          lastToolMessage(outputTail) ?? classification.endDetail
      }
    }
    if (
      owesReport &&
      classification.endReason === 'exited-without-report' &&
      exit.known &&
      exit.code === 0 &&
      !existingReport &&
      !fileReport
    ) {
      classification.outcome = 'handed_off'
      classification.endDetail = CLEAN_EXIT_NOTICE
    }
    if (reportsUnknown) classification = endedWithReportsUnknown(exit)
    if (classification.endClass === 'ok' && !classification.modelError) {
      await this.recordModelStarted(entry)
    }
    if (executionId && this.options.admission) {
      const leaseId = this.serverLeases.get(entry.id) ?? null
      this.serverLeases.delete(entry.id)
      await this.options.admission.finish(
        executionId,
        leaseId,
        cancelledBeforeSpawn
          ? 'cancelled'
          : requestExitClass({
              classification,
              cause: exit.cause,
              signal: exit.signal,
              exitKnown: exit.known,
              oomKilled,
            }),
        classification.endDetail
      )
    }
    let reportId = existingReport?.id ?? null
    let report: LeftReport = existingReport || fileReport ? 'worker' : null
    if (executionId && !ownedElsewhere) {
      const quotaExit = classification.endReason === 'usage-limit'
      const startupFailure = classification.runtimeStatus === 'startup_failed'
      const queueRecoveryReport = async () => {
        const recovery = buildRecoveryReport({
          executionId,
          classification,
          exit,
          harness:
            (entry.nativeRef && parseNativeRef(entry.nativeRef)?.harness) ||
            entry.launch?.route ||
            entry.launch?.command[0] ||
            'the harness',
          durationMs: exit.at - (entry.spawnedAt ?? entry.registeredAt),
          lastActivity: session ? lastActivity(session) : null,
          changes,
          scope,
          sharedTree: entry.sharedTree,
          // Streamed output stays local; early failures may carry a bounded diagnostic.
          outputTail:
            entry.launch?.tap &&
            (endedAtOnce ||
              (!startupFailure && classification.endReason !== 'no-work'))
              ? ((exit.cause === 'exit' &&
                exit.known &&
                exit.code !== null &&
                exit.code !== 0 &&
                exit.at - (entry.spawnedAt ?? entry.registeredAt) <= 90_000
                  ? earlyHarnessError(outputTail)
                  : null) ??
                (endedAtOnce ? lastToolMessage(outputTail) : null) ??
                'Harness output stays on the machine; live capture sends metadata only.')
              : outputTail,
          ...(startupFailure
            ? {
                startupFailure: true,
                launchCommand: entry.launch?.command ?? null,
              }
            : {}),
          ...(quotaExit
            ? { quotaAttempt: (entry.startupAttempts ?? []).length }
            : {}),
        })
        await outbox.enqueue(`report:${recovery.sourceRef}`, executionId, {
          kind: 'report',
          body: recovery,
        })
        report = 'recovery'
      }
      // File the worker's own text before the terminal update. Never replace
      // it with a synthetic report or retry the same attempt after a handoff.
      if (fileReport?.sourceRef)
        await outbox.enqueue(`report:${fileReport.sourceRef}`, executionId, {
          kind: 'report',
          body: fileReport,
        })
      // A startup retry can replace the current attempt and clear its log.
      if (owesReport && !existingReport && !fileReport && quotaExit)
        await queueRecoveryReport()
      if (
        entry.managed &&
        !existingReport &&
        !fileReport &&
        exit.cause === 'exit' &&
        exit.at - (entry.spawnedAt ?? entry.registeredAt) <= 90_000 &&
        !classification.modelError &&
        (quotaExit || classification.endReason === 'auth') &&
        this.options.onStartupFailure &&
        (await this.options
          .onStartupFailure(entry, classification, outputTail ?? '')
          .catch((error) => {
            this.options.log(
              `startup retry failed for ${entry.id}: ${String(error)}`
            )
            return false
          }))
      )
        return
      if (changes && entry.baseline) {
        await outbox.enqueue(`changes:${executionId}`, executionId, {
          kind: 'changes',
          body: {
            ...(await remoteUrl(entry.baseline.root).then((url) =>
              url ? { remoteUrl: url } : {}
            )),
            baseRevision: entry.baseline.head,
            truncated: changes.paths.length > 2000,
            paths: changes.paths
              .slice(0, 2000)
              .map((path) => ({ path, status: 'modified' })),
          },
        })
      }
      // While the reports are unknown, one may exist: Projects adds this if none does.
      if (
        owesReport &&
        !reportsUnknown &&
        !existingReport &&
        !fileReport &&
        !quotaExit
      )
        await queueRecoveryReport()
      const artifacts = await this.options
        .sessionArtifacts?.(entry, session)
        .catch(() => null)
      const leftoverProcesses = exit.leftoverProcessesStopped
      const leftoverNote = leftoverProcesses?.length
        ? formatLeftoverProcessesNote(leftoverProcesses)
        : null
      const baseEndDetail =
        classification.quota?.limitText ?? classification.endDetail
      const finalEndDetail =
        leftoverNote &&
        classification.endClass !== 'quota' &&
        classification.endClass !== 'auth'
          ? baseEndDetail
            ? `${baseEndDetail} ${leftoverNote}`
            : leftoverNote
          : baseEndDetail
      // The live view shows only this fixed reason and reset time; the raw
      // end text stays in endDetail for Details (PROJ-214).
      const endFace = classifyEndFace(classification)
      const metadata: Record<string, unknown> = {
        ...(artifacts ?? {}),
        ...(endFace ? { endFace } : {}),
        ...(leftoverProcesses?.length
          ? {
              leftoverProcessesStopped: leftoverProcesses,
              leftoverProcessesNote: leftoverNote,
            }
          : {}),
      }
      // A terminal runtime update can trigger server recovery for a worker
      // whose session is still open. No process existed for this cancellation.
      if (!cancelledBeforeSpawn)
        await outbox.enqueue(
          `ru:${executionId}:${classification.runtimeStatus}`,
          executionId,
          {
            kind: 'runtime-update',
            body: {
              runtimeStatus: classification.runtimeStatus,
              exitCode: exit.known ? exit.code : null,
              ...(exit.signal ? { signal: exit.signal } : {}),
              endReason: classification.endReason,
              endDetail: classification.endReason ? finalEndDetail : null,
              endClass: classification.endClass,
              endNotice: formatEndNotice({
                classification,
                account:
                  entry.launch?.usageAccount ??
                  entry.launch?.harness ??
                  'unknown',
                bucket:
                  classification.quota?.bucket ??
                  createBucketMap().bucketOf(
                    entry.launch?.harness ?? '',
                    entry.launch?.model
                  ),
                run: entry.launch?.runId ?? session?.runId ?? 'unknown',
                machine: this.options.machineLabel ?? this.options.machineId,
                cwd: entry.cwd,
                executionId,
                changedFiles: changes?.paths.length ?? null,
                sharedTree: entry.sharedTree,
                reportWritten:
                  !!existingReport ||
                  !!fileReport ||
                  !!reportReady ||
                  !!entry.reportReadyAt,
                outputTail: entry.launch?.tap ? '' : (outputTail ?? ''),
                attempts: entry.startupAttempts,
                leftoverProcesses,
              }),
              // Projects keeps a detail only behind an end reason.
              ...(reportsUnknown ? { terminationReason: finalEndDetail } : {}),
              ...(classification.quota
                ? {
                    quotaResetAt: classification.quota.resetAt,
                  }
                : {}),
              ...(reportReady ? { reportReady } : {}),
              scopeViolations: [...scope.outsideScope, ...scope.forbidden],
              ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
            },
          }
        )
      await outbox.flush()
      // The server also finalizes; end the session unless the server already
      // confirmed it ended (enqueue even when the read failed so the outbox retries).
      // With unknown reports Projects ends it, because it can read them.
      if (
        !reportsUnknown &&
        (!session || (session.endedAt == null && session.state !== 'ended'))
      )
        await outbox.enqueue(`end:${executionId}`, executionId, {
          kind: 'end-session',
          body: {
            outcome: cancelledBeforeSpawn
              ? 'canceled'
              : classification.outcome,
            summary:
              endFace &&
              (classification.endReason === 'usage-limit' ||
                classification.endReason === 'auth')
                ? endFaceSummary(endFace)
                : classification.endReason
                  ? formatEndReason(classification.endReason, finalEndDetail)
                  : (finalEndDetail ?? leftoverNote ?? 'Process ended'),
            ...(classification.endReason
              ? {
                  endReason: classification.endReason,
                  ...(finalEndDetail ? { endDetail: finalEndDetail } : {}),
                }
              : {}),
            changedPaths: (changes?.paths ?? []).slice(0, 500),
          },
        })
      await outbox.flush()
      reportId =
        reportId ??
        this.state.entries[entry.id]?.reportId ??
        this.state.entries[entry.id]?.recoveryReportId ??
        null
      // After the report and end of session, so a slow transcript never delays them.
      await this.usageCaptureState(entry.id).running
      await this.captureUsage(entry, { final: true, session })
      this.usageCaptures.delete(entry.id)
    }
    await this.revokeObserver(entry.id)
    if (this.stopped) return
    const seq = this.state.eventSeq + 1
    const refusalDetail =
      classification.quota?.limitText ?? classification.endDetail
    await this.record({
      type: 'process.finalized',
      id: entry.id,
      patch: {
        phase: 'finalized',
        finalizedAt: this.now(),
        seq,
        runtimeStatus: classification.runtimeStatus,
        endReason: classification.endReason,
        ...((classification.endClass === 'auth' ||
          classification.endClass === 'quota') &&
        refusalDetail
          ? { endDetail: refusalDetail }
          : {}),
        reportId,
      },
    })
    this.options.log(
      `finalized ${entry.id}: ${classification.runtimeStatus} ${classification.endReason ?? ''}`
    )
    if (entry.pid) await removePidEntry(this.options.homeDir, entry.pid)
    this.children.delete(entry.id)
    this.liveEvidence.delete(entry.id)
    this.lastActivityAt.delete(entry.id)
    this.lastModelSuccessAt.delete(entry.id)
    this.lastLogStat.delete(entry.id)
    this.lastActivityStat.delete(entry.id)
    this.pollingQuota.delete(entry.id)
    this.pollingSession.delete(entry.id)
    this.modelRecorded.delete(entry.id)
    this.intents.delete(entry.id)
    this.notify(this.state.entries[entry.id]!)
    void this.admitQueued()
    if (entry.managed && this.options.onManagedExit) {
      await this.options
        .onManagedExit(entry, classification, outputTail ?? '', report)
        .catch((error) => {
          this.options.log(
            `warning: onManagedExit failed for ${entry.id}: ${error instanceof Error ? error.message : String(error)}`
          )
        })
    }
  }

  /** Records report IDs returned by the durable report outbox. */
  /**
   * The API refused a session's events because its observer stopped. While the
   * process lives, the tap registers a new observer for the events that follow.
   */
  onObserverGone(executionId: string, observerId: string): void {
    const entry = this.byExecution(executionId)
    if (!entry || this.observers.get(entry.id) !== observerId) return
    this.observers.delete(entry.id)
    if (!this.isCurrentRunning(entry)) return
    this.launchTapRuntime.get(entry.id)?.forgetObserver?.()
    this.taps.get(entry.id)?.forgetObserver()
  }

  async onDelivered(op: QueuedOp, result: Extract<Delivery, { ok: true }>) {
    if (op.kind !== 'report' || !result.reportId) return
    const entry = this.byExecution(op.executionId)
    if (entry && op.key === `report:${workerFileSourceRef(op.executionId)}`) {
      if (entry.reportId === null)
        await this.record({
          type: 'report.worker_file_submitted',
          id: entry.id,
          patch: { reportId: result.reportId },
        })
      return
    }
    if (entry && isRecoveryReportKey(op.key, op.executionId))
      await this.record({
        type: 'report.recovery_submitted',
        id: entry.id,
        patch: { recoveryReportId: result.reportId },
      })
  }

  // --- queries ------------------------------------------------------------

  summary(entry: Entry): DaemonProcessSummary {
    const evidence = this.liveEvidence.get(entry.id)
    const showQuota =
      evidence !== undefined &&
      evidence.parsed.class === 'quota' &&
      !evidence.startup
    const admission = this.queuedAdmission.get(entry.id)
    const reason = this.queuedReason.get(entry.id)
    const timedPhase =
      entry.phase === 'queued'
        ? 'queued'
        : entry.phase === 'running' &&
            entry.runtimeStatus !== 'running' &&
            entry.runtimeStatus !== 'connected' &&
            !this.connected.has(entry.id) &&
            !this.worked.has(entry.id) &&
            !this.sawHarnessEvent.has(entry.id) &&
            !entry.reportReadyAt
          ? 'starting'
          : null
    const notice =
      entry.managed && timedPhase
        ? workerStartupNotice({
            phase: timedPhase,
            since:
              timedPhase === 'queued' ? entry.registeredAt : entry.spawnedAt,
            now: this.now(),
            deadlineMs: this.timing.startupNoticeMs,
            reasonCode:
              admission?.reasonCode ??
              (reason ? localReasonCode(reason) : null),
            detail: admission?.reason ?? reason,
            queuePosition: admission?.queuePosition,
            observerRefused: Boolean(entry.observerRefused),
          })
        : null
    return {
      executionId: entry.executionId,
      parentExecutionId: entry.parentExecutionId,
      nativeRef: entry.nativeRef,
      pid: entry.pid,
      managed: entry.managed,
      phase: entry.phase,
      cwd: entry.cwd,
      startedAt: entry.spawnedAt ?? entry.registeredAt,
      lastActivityAt: this.activityOf(entry),
      ...(entry.launch?.harness ? { harness: entry.launch.harness } : {}),
      ...(entry.launch?.model ? { model: entry.launch.model } : {}),
      ...(entry.launch?.accountRef
        ? { accountRef: entry.launch.accountRef }
        : {}),
      ...(entry.launch?.usageAccount || entry.launch?.account
        ? { account: entry.launch.usageAccount ?? entry.launch.account }
        : {}),
      ...(showQuota
        ? {
            quotaExhausted: {
              at: evidence.detectedAt,
              detail: evidence.parsed.evidence || null,
              resetsAt: evidence.parsed.resetsAt ?? null,
            },
          }
        : {}),
      runtimeStatus: entry.runtimeStatus,
      ...(notice ? { startupNotice: notice } : {}),
      ...(entry.observerRefused && entry.phase === 'running'
        ? { unobserved: true }
        : {}),
      ...(entry.phase === 'queued' && this.queuedReason.get(entry.id)
        ? { queuedReason: this.queuedReason.get(entry.id) }
        : {}),
      ...(entry.phase === 'queued' && this.queuedAdmission.get(entry.id)
        ? { admission: this.queuedAdmission.get(entry.id) }
        : {}),
      endReason: entry.endReason,
      reportId: entry.reportId ?? entry.recoveryReportId,
    }
  }

  /**
   * Whether a restart now would interrupt a worker: one that is starting, or
   * one running as this daemon's own child because the machine cannot give it
   * a scope. A worker in its own scope, and a launch that is only waiting for
   * a dependency or a slot, both carry on under the next daemon.
   */
  hasActiveStarts(): boolean {
    if (
      this.launchRequests.size > 0 ||
      this.spawning.size > 0 ||
      this.admittingEntries.size > 0
    )
      return true
    const scoped =
      this.options.workerScopes === true &&
      (this.options.scopeSupport ?? detectScopeSupport)() !== null
    return (
      !scoped &&
      this.entries().some((entry) => entry.managed && entry.phase === 'running')
    )
  }

  processes() {
    return this.entries().map((entry) => this.summary(entry))
  }

  async childrenOf(params: {
    parentExecutionId?: string
    parentNativeRef?: string
  }) {
    const parentId =
      params.parentExecutionId ??
      this.entries().find((entry) => entry.nativeRef === params.parentNativeRef)
        ?.executionId ??
      undefined
    const remote = parentId
      ? ((await this.options.api()?.wholeSession(parentId))?.children ?? []).filter(
          (child) => child.parentId === undefined || child.parentId === parentId
        )
      : []
    if (parentId) await this.followReparented(parentId, remote)
    const local = this.entries()
      .filter((entry) => parentId && entry.parentExecutionId === parentId)
      .map((entry) => this.summary(entry))
    const known = new Set(local.map((child) => child.executionId))
    for (const child of remote)
      if (!known.has(child.id))
        local.push({
          executionId: child.id,
          parentExecutionId: parentId ?? null,
          nativeRef: child.nativeRef ?? null,
          pid: null,
          managed: false,
          phase: child.endedAt ? 'finalized' : 'running',
          cwd: '',
          startedAt: Date.parse(child.startedAt),
          runtimeStatus: child.processStatus ?? null,
          endReason: child.endReason?.reason ?? null,
          reportId: child.report?.id ?? null,
        })
    return local
  }

  /**
   * Takes over the parent the server has now for a session: `eight76 reparent`
   * moves it under another one, or with null to the top level.
   */
  private async followParent(
    entry: Entry,
    session: { id: string; parentId?: string | null }
  ) {
    if (
      this.state.entries[entry.id] !== entry ||
      entry.phase === 'finalized' ||
      session.id !== entry.executionId ||
      session.parentId === undefined ||
      session.parentId === entry.parentExecutionId
    )
      return
    await this.record({
      type: 'watch.registered',
      id: entry.id,
      patch: { parentExecutionId: session.parentId },
    })
  }

  /** A queued launch has no process to poll, but its session can be moved. */
  private async watchQueuedParent(entry: Entry, now: number) {
    if (!entry.executionId) return
    const last = this.pollingSession.get(entry.id) ?? 0
    if (now - last < this.timing.sessionPollMs) return
    this.pollingSession.set(entry.id, now)
    const session = await this.options
      .api()
      ?.session(entry.executionId)
      .catch(() => null)
    if (session && !this.stopped) await this.followParent(entry, session)
  }

  /**
   * `eight76 reparent` moves a session on the server. An open entry the server
   * lists under this parent moves here, and one it no longer lists takes the
   * parent the server has now.
   */
  private async followReparented(
    parentId: string,
    listed: readonly { id: string; parentId?: string | null }[]
  ) {
    for (const child of listed) {
      const entry = this.byExecution(child.id)
      if (entry) await this.followParent(entry, child)
    }
    const ids = new Set(listed.map((child) => child.id))
    for (const entry of this.entries()) {
      if (
        entry.parentExecutionId !== parentId ||
        entry.phase === 'finalized' ||
        !entry.executionId ||
        ids.has(entry.executionId)
      )
        continue
      const current = await this.options
        .api()
        ?.session(entry.executionId)
        .catch(() => null)
      if (current) await this.followParent(entry, current)
    }
  }

  private eventOf(entry: Entry): DaemonEvent {
    const waitReason = waitReasonFor({
      runtimeStatus: entry.runtimeStatus!,
      endReason: entry.endReason,
    })
    return {
      seq: entry.seq ?? 0,
      executionId: entry.executionId,
      parentExecutionId: entry.parentExecutionId,
      runtimeStatus: entry.runtimeStatus!,
      endReason: entry.endReason,
      ...(waitReason ? { waitReason } : {}),
      ...(entry.endDetail ? { endDetail: entry.endDetail } : {}),
      reportId: entry.reportId ?? entry.recoveryReportId,
    }
  }

  private notify(entry: Entry) {
    this.waiters = this.waiters.filter((waiter) => {
      if (!waiter.filter(entry)) return true
      clearTimeout(waiter.timer)
      waiter.resolve(this.eventOf(entry))
      return false
    })
  }

  recordRouteEvent(params: {
    scopeKey: string
    status: 'suspended' | 'restored' | 'healthy'
    reason?: string | null
    resetAt?: number | null
  }): DaemonEvent {
    const seq = ++this.state.eventSeq
    const event: DaemonEvent = {
      seq,
      executionId: null,
      parentExecutionId: null,
      runtimeStatus: params.status === 'suspended' ? 'suspended' : 'running',
      endReason: null,
      reportId: null,
      route: {
        scopeKey: params.scopeKey,
        status: params.status,
        reason: params.reason ?? null,
        resetAt: params.resetAt ?? null,
      },
    }
    this.routeEvents.push(event)
    this.waiters = this.waiters.filter((waiter) => {
      if (!waiter.any || (waiter.after !== undefined && seq <= waiter.after)) {
        return true
      }
      clearTimeout(waiter.timer)
      waiter.resolve(event)
      return false
    })
    if (params.status === 'suspended' && params.reason === 'quota') {
      const now = this.now()
      const buckets = createBucketMap(readBucketOverrides(this.options.homeDir))
      for (const entry of this.entries()) {
        if (
          !this.isCurrentRunning(entry) ||
          !entry.managed ||
          !entry.launch?.harness ||
          this.liveEvidence.has(entry.id) ||
          this.intents.has(entry.id)
        )
          continue
        if (
          routeScopeMatchesWorker(
            params.scopeKey,
            {
              harness: entry.launch.harness,
              accountRef: entry.launch.accountRef,
              model: entry.launch.model,
            },
            buckets
          )
        ) {
          const bucket = buckets.bucketOf(
            entry.launch.harness,
            entry.launch.model
          )
          void this.handleLiveQuotaOrAuth(
            entry,
            {
              class: 'quota',
              bucket,
              ...(params.resetAt !== null && params.resetAt !== undefined
                ? { resetsAt: params.resetAt }
                : {}),
              evidence: formatAccountQuotaDetail(
                entry.launch.harness,
                bucket,
                params.resetAt
              ),
            },
            '',
            now,
            { recordRoute: false }
          )
        }
      }
    }
    return event
  }

  /**
   * The next terminal event after `after`. Without `after`, a parent-wide wait
   * continues from the last event it returned in this daemon run.
   */
  nextEvent(
    params: EventsNextParams,
    signal?: AbortSignal
  ): Promise<DaemonEvent | null> {
    if (signal?.aborted) return Promise.resolve(null)
    const cursorKey = params.parentExecutionId
    const after =
      params.after ??
      (cursorKey && !params.executionId && params.consume !== false
        ? this.consumed.get(cursorKey)
        : 0) ??
      0
    const matches = (entry: Entry) =>
      isTerminal(entry) &&
      (params.sinceMs === undefined ||
        (entry.exit?.at ?? 0) >= params.sinceMs) &&
      (entry.seq !== null
        ? entry.seq > after
        : Boolean(params.executionId) && after === 0) &&
      (params.executionId
        ? entry.executionId === params.executionId
        : params.parentExecutionId
          ? entry.parentExecutionId === params.parentExecutionId
          : true)
    const advance = (event: DaemonEvent | null) => {
      if (event && cursorKey && !params.executionId && params.consume !== false)
        this.consumed.set(cursorKey, event.seq)
      return event
    }
    const readyEntries = this.entries()
      .filter(matches)
      .map((e) => this.eventOf(e))
    const readyRoutes = params.any
      ? this.routeEvents.filter((e) => e.seq > after)
      : []
    const ready = [...readyEntries, ...readyRoutes].sort(
      (a, b) => a.seq - b.seq
    )[0]
    if (ready) return Promise.resolve(advance(ready))
    if (params.timeoutMs <= 0) return Promise.resolve(null)
    return new Promise((resolve) => {
      let settled = false
      const settle = (event: DaemonEvent | null, shouldAdvance: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(waiter.timer)
        signal?.removeEventListener('abort', onAbort)
        this.waiters = this.waiters.filter((item) => item !== waiter)
        resolve(shouldAdvance ? advance(event) : event)
      }
      const onAbort = () => settle(null, false)
      const waiter: Waiter = {
        filter: matches,
        any: Boolean(params.any),
        after,
        resolve: (event) => settle(event, true),
        timer: setTimeout(() => settle(null, false), params.timeoutMs),
      }
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true })
      }
      this.waiters.push(waiter)
    })
  }

  async usageTrackingEnabled(projectId: string): Promise<boolean> {
    const api = this.options.api()
    if (!api?.usageTrackingEnabled) return false
    try {
      return await api.usageTrackingEnabled(projectId)
    } catch {
      return false
    }
  }

  /** Periodic capture runs beside the heartbeat loop, never inside it, one at a time per entry. */
  private scheduleUsageCapture(entry: Entry): void {
    const state = this.usageCaptureState(entry.id)
    if (state.running) return
    state.running = this.captureUsage(entry, { final: false }).finally(() => {
      state.running = null
    })
  }

  /** The last read for an ended execution whose process went on with another one. */
  private finishReplacedUsage(ended: Entry): void {
    const state = this.usageCaptures.get(ended.id) ?? createUsageCaptureState()
    this.usageCaptures.delete(ended.id)
    void Promise.resolve(state.running).then(() =>
      this.captureUsage(ended, { final: true }, state)
    )
  }

  private usageCaptureState(entryId: string) {
    let state = this.usageCaptures.get(entryId)
    if (!state) {
      state = createUsageCaptureState()
      this.usageCaptures.set(entryId, state)
    }
    return state
  }

  private async captureUsage(
    entry: Entry,
    read: { final: boolean; session?: AgentSession | null },
    state = this.usageCaptureState(entry.id)
  ): Promise<void> {
    await captureUsageFor({
      deps: {
        api: this.options.api(),
        outbox: this.options.outbox,
        homeDir: this.options.homeDir,
        machineId: this.options.machineId,
        log: this.options.log,
      },
      entry,
      executionId: entry.executionId,
      state,
      final: read.final,
      hasOwnExecution: (nativeSessionId) =>
        Object.values(this.state.entries).some(
          (other) =>
            other.id !== entry.id &&
            other.executionId !== null &&
            identifySession(other)?.nativeSessionId === nativeSessionId
        ),
      ...(read.session ? { session: read.session } : {}),
      label: entry.id,
    })
  }
}

function lastActivity(session: {
  currentTask: string | null
  note: string | null
  lastActivityAt: string | null
}) {
  const text = session.currentTask ?? session.note
  return text && session.lastActivityAt
    ? { text, time: session.lastActivityAt }
    : null
}
