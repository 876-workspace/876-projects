import { createHash } from 'node:crypto'
import { open, readFile, stat, writeFile } from 'node:fs/promises'
import { uptime } from 'node:os'
import { dirname } from 'node:path'

import type {
  DaemonEvent,
  DaemonPaths,
  DaemonProcessSummary,
  EventsNextParams,
  LaunchParams,
  WatchRegisterParams,
} from '@876/projects/agent-daemon'
import { formatEndReason } from '@876/projects/agent-end-reason'
import {
  parseNativeRef,
  processStartTime,
  removePidEntry,
} from '@876/projects/agent-lineage'

import type { AgentSession, ExecutionReport } from '@876/projects'
import type { ProbeTokens } from './usage-probe.js'

import { catalogHarnessKey } from '../harness.js'
import type { HookEvent, HookHarness } from '../integration/hook-normalize.js'
import { handleHookEvent } from '../integration/hook-run.js'
import {
  prepareObserverRegistration,
  type LaunchProjectsClient,
} from '../projects.js'

import {
  ADMISSION_RECHECK_MS,
  availableMemoryMb,
  DEFAULT_MIN_MEMORY_MB,
  decideAdmission,
} from './queue.js'
import type { BriefScope, DaemonApi } from './api.js'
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
} from './classify.js'
import { queueHeartbeats, HEARTBEAT_MS } from './heartbeat.js'
import { identifySession } from './resume.js'
import { findTranscript } from './session-artifacts.js'
import {
  buildFingerprint,
  readClaudeSession,
  readCodexRollout,
  type HistoryUsageObservation,
  type LimitInput,
} from './usage-readers.js'
import type { Journal } from './journal.js'
import {
  runtimeEventsKey,
  type Delivery,
  type Outbox,
  type QueuedOp,
} from './outbox.js'
import {
  pruneRunLogs,
  readLogTail,
  runLogPath,
  spawnManaged,
  type Spawned,
} from './processes.js'
import {
  liveProcessGroup,
  readExecutionMatches,
  readProcfs,
  readPs,
  type ProcessTable,
  type RawProcess,
} from './observer.js'
import { buildRecoveryReport } from './recovery-report.js'
import { recordLaunchedHarnessModel } from './preflight.js'
import { dropPartialFirstLine, isEight76RefusalLine } from '../end-reason.js'
import { parseHarnessEnd, type QuotaParse } from './quota-parsers.js'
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
import { createAgyStreamParser } from './taps/agy-stream.js'
import { createClaudeStreamParser } from './taps/claude-stream.js'
import { createCodexStreamParser } from './taps/codex-stream.js'
import { endClassOf } from './taps/end-class.js'
import type { ObserverTokens } from './taps/observer-tokens.js'
import { TapRunner, type TapSink } from './taps/runner.js'
import type { StreamParser, StreamParserOptions } from './taps/types.js'
import { isProcessAlive, scanPidRegistry } from './watcher.js'

type StreamParserSpec = {
  hookHarness: HookHarness
  createParser: (options: StreamParserOptions) => StreamParser
}

const STREAM_PARSERS: Record<string, StreamParserSpec> = {
  agy: {
    hookHarness: 'agy',
    createParser: createAgyStreamParser,
  },
  antigravity: {
    hookHarness: 'agy',
    createParser: createAgyStreamParser,
  },
  claude: {
    hookHarness: 'claude-code',
    createParser: createClaudeStreamParser,
  },
  'claude-code': {
    hookHarness: 'claude-code',
    createParser: createClaudeStreamParser,
  },
  codex: {
    hookHarness: 'codex',
    createParser: createCodexStreamParser,
  },
}

export const SHARED_TREE_WARNING = (cwd: string) =>
  `Another worker is active in ${cwd}. Workers in one tree see each other's changes; give them disjoint scopePaths or separate trees.`

export type EngineTiming = {
  pollMs: number
  scanMs: number
  heartbeatMs: number
  admissionMs: number
  startupWindowMs: number
  startupPollMs: number
  reportWaitMs: number
  reportPollMs: number
  killGraceMs: number
  /** Grace period after a worker leader exits while descendants remain before stopping them. */
  leftoverGraceMs: number
  /** A report file counts as final once it has been unchanged this long. */
  reportStableMs: number
  /** Finalized entries stay available to `wait` this long. */
  retainMs: number
}
export const DEFAULT_TIMING: EngineTiming = {
  pollMs: 2000,
  scanMs: 10_000,
  heartbeatMs: HEARTBEAT_MS,
  admissionMs: ADMISSION_RECHECK_MS,
  startupWindowMs: 240_000,
  startupPollMs: 30_000,
  reportWaitMs: 30_000,
  reportPollMs: 5000,
  killGraceMs: 10_000,
  leftoverGraceMs: 120_000,
  reportStableMs: 60_000,
  retainMs: 24 * 3_600_000,
}

export type LaunchTapRuntime = {
  registerObserver?: (
    input: Parameters<LaunchProjectsClient['registerObserver']>[0]
  ) => Promise<{ id: string } | { refused: string } | null>
  revokeObserverCredential?: (credentialId: string) => Promise<void>
  observerTokens?: ObserverTokens
  onObserverCleared?: () => void
  /** Profile env overrides for account-scoped cache keying (only non-secret config dirs are retained). */
  profileEnv?: Record<string, string>
  /** Verified harness CLI version at launch, when known. */
  harnessVersion?: string | null
}

const MODEL_CACHE_ENV_KEYS = [
  'HOME',
  'CODEX_HOME',
  'CLAUDE_CONFIG_DIR',
] as const

function extractModelCacheEnv(
  env: Record<string, string> | undefined
): Record<string, string> {
  if (!env) return {}
  const picked: Record<string, string> = {}
  for (const key of MODEL_CACHE_ENV_KEYS) {
    const value = env[key]
    if (typeof value === 'string' && value.trim()) {
      picked[key] = value
    }
  }
  return picked
}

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
  readMeminfo?: () => Promise<string>
  /** Whether the kernel log names the pid as an out-of-memory kill; tests inject it. */
  oomKilled?: (pid: number, sinceMs: number) => Promise<boolean>
  /** The process table, for the live-children check; tests inject it. */
  processTable?: () => Promise<ProcessTable>
  /** When this machine booted (epoch ms); a process older than that did not survive a restart. */
  bootedAt?: number
  machine?: {
    tick(
      processIds: string[],
      queuedCount: number,
      force?: boolean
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
    outputTail: string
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
  tap?: EngineTapOptions
  /** Resolves an external T3 thread id by cwd for T3-hosted child processes. */
  resolveT3Thread?: (cwd: string) => Promise<string | null>
}

type Waiter = {
  filter: (entry: Entry) => boolean
  any?: boolean
  after?: number
  resolve: (event: DaemonEvent | null) => void
  timer: ReturnType<typeof setTimeout>
}

const isTerminal = (entry: Entry) => entry.phase === 'finalized'
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Owns the watched and managed processes and their lifecycle to the API. */
/** processes.ts keeps this many characters of a run log. */
const LIVE_TAIL_CHARS = 16_000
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

export class Engine {
  readonly state: DaemonState
  private readonly timing: EngineTiming
  private readonly now: () => number
  private readonly timers: ReturnType<typeof setInterval>[] = []
  private readonly launchEnv = new Map<string, Record<string, string>>()
  private readonly children = new Map<string, Spawned>()
  private readonly taps = new Map<string, TapRunner>()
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
  private readonly consumed = new Map<string, number>()
  private readonly finalizing = new Map<string, Entry>()
  private readonly markingObserverRefused = new Set<string>()
  private readonly retrying = new Set<string>()
  private readonly modelRecorded = new Map<string, Promise<void>>()
  private readonly startupEvidence = new Map<string, QuotaParse>()
  /** Entries whose run log has shown a JSON harness event; a truncated tail never resets it. */
  private readonly sawHarnessEvent = new Set<string>()
  private heartbeatTicks = 0
  /** Per entry: the running usage capture, the transcript path and how many readings were posted. */
  private readonly usageCaptures = new Map<
    string,
    {
      running: Promise<void> | null
      transcriptPath: string | null
      posted: number
    }
  >()
  private readonly queuedReason = new Map<string, string>()
  /** Per entry with a report path: the file's last change and when it stopped changing. */
  private readonly reportWatch = new Map<
    string,
    { mtimeMs: number; size: number; stableSince: number }
  >()
  private waiters: Waiter[] = []
  private routeEvents: DaemonEvent[] = []
  private busy = false
  private admitPending = false
  private polling = false
  private scanning = false
  private stopped = false

  constructor(private readonly options: EngineOptions) {
    this.state = options.state
    this.now = options.now ?? Date.now
    this.timing = { ...DEFAULT_TIMING, ...options.timing }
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
    const members = liveProcessGroup(table, entry.pid, entry.startTime, {
      tracked,
      executionId: entry.managed ? entry.executionId : null,
      excludePid: process.pid,
      maxAgeSeconds,
    })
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
      for (const proc of members) {
        if (proc.pid !== entry.pid) seen.set(proc.pid, proc.startTime)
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
    try {
      process.kill(pid, signal)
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
          process.kill(-entry.pid, sig)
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
      if ((await processStartTime(proc.pid)) !== proc.startTime) continue
      if (proc.pgid === proc.pid && proc.pid !== process.pid) {
        try {
          process.kill(-proc.pid, sig)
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
    session: AgentSession | null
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
      (await isProcessAlive(boundPid, null))
    )
      return true
    return false
  }

  /** Replays the journal against reality, then starts the loops. */
  async start() {
    for (const entry of this.entries()) {
      if (entry.phase === 'finalized') continue
      if (entry.phase === 'exited') void this.finalize(entry)
      else if (entry.phase === 'queued')
        await this.markExited(entry, {
          cause: 'lost',
          detail: 'The queued launch did not start before the daemon stopped.',
        })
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
    every(timing.pollMs, () => this.poll())
    every(timing.scanMs, () => this.scan())
    every(timing.heartbeatMs, () =>
      queueHeartbeats(
        this.entries(),
        this.options.outbox,
        (entry) => this.scheduleUsageCapture(entry),
        ++this.heartbeatTicks,
        () => this.machineHeartbeat()
      )
    )
    every(timing.admissionMs, () => this.admitQueued())
    every(1000, () => this.options.outbox.flush())
    await this.scan()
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
      )?.executionId ?? null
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
    this.envChecked.clear()
    for (const runner of this.taps.values()) {
      void runner.stop({ endClass: 'killed', at: this.now() })
    }
    this.taps.clear()
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer)
      waiter.resolve(null)
    }
    this.waiters = []
  }

  private async machineHeartbeat() {
    const entries = this.entries()
    await this.options.machine
      ?.tick(
        entries
          .filter((entry) => entry.phase === 'running')
          .map((entry) => entry.id),
        entries.filter((entry) => entry.phase === 'queued').length,
        true
      )
      .catch((error) =>
        this.options.log(
          error instanceof Error ? error.message : 'Machine heartbeat failed.'
        )
      )
  }

  // --- registration -------------------------------------------------------

  async register(params: WatchRegisterParams) {
    const id = `pid:${params.pid}:${params.startTime}`
    const known = this.state.entries[id]
    const isT3 = Boolean(
      params.t3Thread || known?.t3Thread || params.threadRef || known?.threadRef
    )
    const owner = params.executionId
      ? this.activeExecutionOwner(params.executionId, id)
      : undefined
    if (owner) {
      if (
        owner.managed &&
        owner.pid === params.pid &&
        owner.startTime === params.startTime &&
        params.nativeRef &&
        !owner.nativeRef
      ) {
        await this.record({
          type: 'watch.registered',
          id: owner.id,
          patch: { nativeRef: params.nativeRef },
        })
      }
      return
    }
    let resolvedSession: AgentSession | null | undefined
    if (params.executionId && (!known || !known.executionId)) {
      resolvedSession =
        (await this.options.api()?.session(params.executionId)) ?? null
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
      const patch: Partial<Entry> = {}
      if (params.executionId && !known.executionId)
        patch.executionId = params.executionId
      if (params.parentExecutionId && !known.parentExecutionId)
        patch.parentExecutionId = params.parentExecutionId
      if (params.briefId && !known.briefId) patch.briefId = params.briefId
      if (isT3 && !known.t3Thread) patch.t3Thread = true
      if (resolvedThreadRef && !known.threadRef)
        patch.threadRef = resolvedThreadRef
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
    knownSession?: AgentSession | null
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
    for (const other of this.entries())
      if (
        other.id !== entry.id &&
        other.phase === 'running' &&
        other.baseline?.root === root
      )
        for (const target of [entry, other])
          if (!target.sharedTree)
            await this.record({
              type: 'watch.registered',
              id: target.id,
              patch: { sharedTree: true },
            })
  }

  // --- managed launches ---------------------------------------------------

  async launch(params: LaunchParams, tapRuntime?: LaunchTapRuntime) {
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
    if (existing && !this.retrying.delete(params.executionId))
      return { accepted: true, state: existing.phase, warnings: [] }
    const id = `exec:${params.executionId}`
    const profileEnv = extractModelCacheEnv(
      tapRuntime?.profileEnv ?? params.env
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
        `${params.profile ?? params.harness ?? 'unknown'} (${params.usageAccount ?? params.account ?? 'unknown'})`,
      ],
      registeredAt: this.now(),
      spawnedAt: null,
      baseline: null,
      launch: {
        runId: params.runId ?? null,
        command: params.command,
        maxRuntimeMs: params.maxRuntimeMs ?? null,
        after: params.after ?? [],
        minMemoryMb: params.minMemoryMb ?? DEFAULT_MIN_MEMORY_MB,
        profile: params.profile ?? null,
        harness: params.harness ?? null,
        model: params.model ?? null,
        account: params.account ?? null,
        usageAccount: params.usageAccount ?? null,
        accountRef: params.accountRef ?? null,
        ...(Object.keys(profileEnv).length > 0 ? { profileEnv } : {}),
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
    this.launchEnv.set(id, params.env)
    if (tapRuntime) this.launchTapRuntime.set(id, tapRuntime)
    await this.record({ type: 'launch.requested', id, entry })
    await this.admitQueued()
    const current = this.state.entries[id]!
    return {
      accepted: true,
      state: current.phase,
      warnings: current.sharedTree ? [SHARED_TREE_WARNING(current.cwd)] : [],
    }
  }

  async recordProbeUsage(executionId: string, tokens: ProbeTokens) {
    const id = `probe:${crypto.randomUUID()}`
    await this.options.outbox.enqueue(id, executionId, {
      kind: 'usage',
      body: {
        observations: [
          {
            ...tokens,
            source: 'probe',
            sourceEventId: id,
            quality: 'reported',
            observedAt: Math.floor(this.now() / 1000),
          },
        ],
      },
    })
    await this.options.outbox.flush()
  }

  /** Called only after an owned startup attempt has exited. */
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
    this.envChecked.delete(entry.id)
    this.connected.delete(entry.id)
    this.modelRecorded.delete(entry.id)
    this.pollingStartup.delete(entry.id)
    this.startupEvidence.delete(entry.id)
    this.sawHarnessEvent.delete(entry.id)
    this.finalizing.delete(entry.id)
    this.retrying.add(executionId)
    await writeFile(runLogPath(this.options.paths.runs, executionId), '', {
      mode: 0o600,
    })
  }

  async admitQueued() {
    if (this.stopped || this.options.machine?.isDraining) return
    if (this.busy) {
      this.admitPending = true
      return
    }
    this.busy = true
    try {
      do {
        this.admitPending = false
        for (const entry of this.entries()) {
          if (this.stopped || this.options.machine?.isDraining) return
          if (entry.phase !== 'queued' || !entry.launch) continue
          const admission = decideAdmission({
            minMemoryMb: entry.launch.minMemoryMb,
            availableMb: await availableMemoryMb(this.options.readMeminfo),
            after: entry.launch.after,
            isTerminal: (executionId) => {
              const dependency = this.byExecution(executionId)
              return !dependency || isTerminal(dependency)
            },
          })
          if (admission.admit) await this.spawn(entry)
          else if (this.queuedReason.get(entry.id) !== admission.reason) {
            this.queuedReason.set(entry.id, admission.reason)
            await this.record({
              type: 'launch.queued',
              id: entry.id,
              message: admission.reason,
            })
          }
        }
      } while (
        this.admitPending &&
        !this.stopped &&
        !this.options.machine?.isDraining
      )
    } finally {
      this.busy = false
    }
  }

  private async spawn(entry: Entry) {
    if (this.options.machine?.isDraining) return
    const env = this.launchEnv.get(entry.id)
    const launch = entry.launch!
    const baseline = await captureBaseline(entry.cwd)
    try {
      await pruneRunLogs(this.options.paths.runs)
      const childEnv: Record<string, string> = {
        ...(this.options.paths.dir && !env?.PROJECTS_DAEMON_DIR
          ? { PROJECTS_DAEMON_DIR: this.options.paths.dir }
          : {}),
        ...(env ?? {}),
      }
      const child = await spawnManaged({
        command: launch.command,
        cwd: entry.cwd,
        env: childEnv,
        logFile: runLogPath(this.options.paths.runs, entry.executionId!),
      })
      this.children.set(entry.id, child)
      this.launchEnv.delete(entry.id)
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
              ? { harness: catalogHarnessKey(launch.harness) }
              : {}),
            ...(launch.account ? { account: launch.account } : {}),
            ...(launch.accountRef ? { accountRef: launch.accountRef } : {}),
            ...(launch.model ? { model: launch.model } : {}),
          },
        }
      )
      await this.record({
        type: 'launch.spawned',
        id: entry.id,
        patch: {
          phase: 'running',
          pid: child.pid,
          startTime: child.startTime,
          spawnedAt: this.now(),
          baseline,
          deadlineAt: launch.maxRuntimeMs
            ? this.now() + launch.maxRuntimeMs
            : null,
        },
      })
      this.startTap(entry, childEnv)
      await this.markSharedTree(entry)
      void child.exited.then((exit) =>
        this.stopped ? undefined : this.handleChildExit(entry, exit)
      )
    } catch {
      this.launchEnv.delete(entry.id)
      if (this.stopped) return
      await this.markExited(entry, {
        cause: 'exit',
        code: null,
        signal: null,
        known: true,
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
      if (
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
    const spec = STREAM_PARSERS[tap.harness]
    if (!spec) return
    const executionId = entry.executionId
    const tapEnv: Record<string, string | undefined> = {
      ...(env ?? {}),
      PWD: entry.cwd,
    }
    const tapRuntime = this.launchTapRuntime.get(entry.id)
    const registerObserver =
      tapRuntime?.registerObserver ?? this.options.tap?.registerObserver
    const handleHook =
      this.options.tap?.handleHook ??
      ((harness, event) =>
        handleHookEvent(harness, event, {
          homeDir: this.options.homeDir,
          env: tapEnv,
        }))

    const sink: TapSink = {
      ensureObserver: async (nativeSessionId) => {
        if (!registerObserver) return null
        const prepared = prepareObserverRegistration({
          executionId,
          adapterInstanceId: executionId,
          externalSessionId: nativeSessionId,
          harnessKey: tap.harness,
          ...(tap.harnessVersion !== undefined
            ? { harnessVersion: tap.harnessVersion }
            : {}),
          ...(tap.projectId ? { projectId: tap.projectId } : {}),
        })
        if (prepared.error !== null) {
          await this.markObserverRefused(entry, prepared.error)
          return null
        }
        let registered: { id: string } | { refused: string } | null
        try {
          registered = await registerObserver(prepared.data)
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          await this.markObserverRefused(entry, reason)
          return null
        }
        if (registered && 'id' in registered) {
          this.observers.set(entry.id, registered.id)
          await this.markObserverRegistered(entry)
          return { observerId: registered.id }
        }
        await this.markObserverRefused(
          entry,
          registered && 'refused' in registered ? registered.refused : null
        )
        return null
      },
      enqueue: async (observerId, events) => {
        await this.options.outbox.enqueue(
          runtimeEventsKey(observerId, events),
          executionId,
          {
            kind: 'runtime-events',
            body: {
              observerId,
              events: events.map((event) => ({ ...event, credentialId: '' })),
            },
          }
        )
      },
      handleHook,
      onModelTurnSucceeded: async (observedAt) => {
        await this.recordTurnQuota(entry, observedAt)
        await this.recordModelStarted(entry)
      },
    }

    const parser = spec.createParser({
      cwd: entry.cwd,
      ...(tap.nativeSessionId ? { nativeSessionId: tap.nativeSessionId } : {}),
      now: () => this.now(),
    })
    const runner = new TapRunner({
      executionId,
      harness: spec.hookHarness,
      harnessVersion: tap.harnessVersion,
      organizationId: tap.organizationId,
      projectId: tap.projectId,
      file: runLogPath(this.options.paths.runs, executionId),
      cwd: entry.cwd,
      level: tap.level,
      provenance: 'stream',
      parser,
      sink,
      ...(tap.nativeSessionId ? { nativeSessionId: tap.nativeSessionId } : {}),
      homeDir: this.options.homeDir,
      now: () => this.now(),
      ...(this.options.tap?.pollMs !== undefined
        ? { pollMs: this.options.tap.pollMs }
        : {}),
    })
    this.taps.set(entry.id, runner)
    runner.start()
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
    await runner.stop({ endClass, at: exit.at }).catch((error) => {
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
      await this.markExited(entry, {
        cause: 'cancelled',
        detail: reason ?? null,
      })
      return true
    }
    this.intents.set(entry.id, { cause: 'cancelled', detail: reason ?? null })
    await this.beginStop(entry)
    return true
  }

  // --- watching -----------------------------------------------------------

  private async scan() {
    if (this.stopped || this.scanning) return
    this.scanning = true
    try {
      for (const registered of await scanPidRegistry(this.options.homeDir)) {
        if (this.stopped) return
        const id = `pid:${registered.pid}:${registered.startTime}`
        const known = this.state.entries[id]
        if (known?.phase === 'finalized') continue
        if (
          !known &&
          !(await isProcessAlive(registered.pid, registered.startTime))
        ) {
          await removePidEntry(this.options.homeDir, registered.pid)
          continue
        }
        if (this.stopped) return
        await this.register({
          pid: registered.pid,
          startTime: registered.startTime,
          nativeRef: registered.nativeRef,
          cwd: registered.cwd,
          ...(registered.executionId
            ? { executionId: registered.executionId }
            : {}),
        })
      }
      if (this.stopped) return
      await this.admitQueued()
      if (this.stopped) return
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
        if (!this.isCurrentRunning(entry) || !entry.pid) continue
        if (
          entry.managed &&
          entry.launch?.harness &&
          !this.startupEvidence.has(entry.id) &&
          !this.intents.has(entry.id) &&
          now - (entry.spawnedAt ?? entry.registeredAt) <= 90_000
        ) {
          const logPath = runLogPath(
            this.options.paths.runs,
            entry.executionId!
          )
          const { tail, sawEvent } = await this.startupTail(entry.id, logPath)
          if (
            !this.isCurrentRunning(entry) ||
            this.startupEvidence.has(entry.id) ||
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
            buckets: createBucketMap(readBucketOverrides(this.options.homeDir)),
          })
          if (
            (parsed.class === 'quota' || parsed.class === 'auth') &&
            !isEight76RefusalLine(parsed.evidence)
          ) {
            this.startupEvidence.set(entry.id, parsed)
            const classification = classifyExit({
              exitCode: 1,
              signal: null,
              exitKnown: true,
              connected: this.connected.has(entry.id),
              observerRefused: Boolean(entry.observerRefused),
              diedDuringStartup: true,
              managed: true,
              outputTail: tail,
              reportResult: null,
              maxRuntimeMs: entry.launch.maxRuntimeMs,
              cause: 'exit',
              detail: null,
              now: Math.floor(now / 1000),
              launch: {
                harness: entry.launch.harness,
                model: entry.launch.model ?? '',
              },
            })
            await this.options
              .onStartupEvidence?.(entry, classification, tail)
              .catch((error) =>
                this.options.log(
                  `startup quota recording failed for ${entry.id}: ${String(error)}`
                )
              )
            if (!this.isCurrentRunning(entry)) continue
            await this.beginStop(entry)
            continue
          }
        }
        const table = await tableOf()
        if (!this.isCurrentRunning(entry)) continue
        if (this.children.has(entry.id)) {
          const members = await this.liveMembers(entry, table)
          if (!this.isCurrentRunning(entry)) continue
          if (this.stoppingEntries.has(entry.id))
            await this.stopTick(entry, members, now, table)
        } else {
          // A process this daemon did not start, started before a restart, or whose
          // leader exited while descendants or process-group members remained alive.
          const { alive, members } = await this.isEntryAlive(entry, table, true)
          if (!this.isCurrentRunning(entry)) continue
          if (!alive) {
            const pending = this.pendingExits.get(entry.id)
            this.pendingExits.delete(entry.id)
            await this.markExited(
              entry,
              pending ?? { cause: 'exit', known: false }
            )
            continue
          }
          let pending = this.pendingExits.get(entry.id)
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
              pending = { cause: 'exit', known: false, leaderExitedAt: now }
              this.pendingExits.set(entry.id, pending)
            }
          }
          if (this.stoppingEntries.has(entry.id)) {
            if (this.leftoverStopped.has(entry.id))
              this.recordLeftoverProcesses(entry, members)
            await this.stopTick(entry, members, now, table)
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
        if (entry.managed) await this.watchStartup(entry, now)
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

  /** Never kills: an unconfirmed start is journaled for a later notice. */
  private async watchStartup(entry: Entry, now: number) {
    if (this.connected.has(entry.id) || !entry.executionId) return
    const last = this.pollingStartup.get(entry.id) ?? 0
    if (now - last < this.timing.startupPollMs) return
    this.pollingStartup.set(entry.id, now)
    const status = (
      await this.options
        .api()
        ?.session(entry.executionId)
        .catch(() => null)
    )?.processStatus
    if (status === 'connected' || status === 'running') {
      this.connected.add(entry.id)
      return
    }
    if (
      !entry.startupUnconfirmed &&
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
      profileEnv: entry.launch.profileEnv ?? {},
      harnessVersion:
        entry.launch.harnessVersion !== undefined
          ? entry.launch.harnessVersion
          : (entry.launch.tap?.harnessVersion ?? undefined),
    })
    this.modelRecorded.set(entry.id, writePromise)
    await writePromise
  }

  private async recordTurnQuota(entry: Entry, observedAt: number): Promise<void> {
    await this.options.onModelTurnSucceeded?.(entry, observedAt)
      .catch((error) => this.options.log(`Quota observation failed for ${entry.id}: ${String(error)}`))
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
    }
  ) {
    const current = this.state.entries[entry.id]
    if (
      this.stopped ||
      (current !== undefined && current !== entry) ||
      entry.phase === 'exited' ||
      entry.phase === 'finalized'
    )
      return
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
    await this.record({
      type: 'process.exited',
      id: entry.id,
      patch: { phase: 'exited', exit: record },
    })
    if (this.stopped) return
    void this.finalize(entry).catch((error) =>
      this.options.log(`finalize ${entry.id} failed: ${String(error)}`)
    )
  }

  /** A report the worker filed itself (not one this daemon or the server wrote). */
  private workerReport(reports: ExecutionReport[] | null) {
    return (
      reports?.find(
        (report) =>
          report.kind !== 'recovery' &&
          (report.status === 'final' || report.status === 'partial')
      ) ?? null
    )
  }

  private async awaitWorkerReport(executionId: string) {
    const deadline = this.now() + this.timing.reportWaitMs
    for (;;) {
      if (this.stopped) return null
      const report = this.workerReport(
        (await this.options.api()?.reports(executionId)) ?? null
      )
      if (report || this.stopped || this.now() >= deadline) return report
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
    const oomKilled =
      entry.managed && entry.pid && exit.known && exit.signal === 'SIGKILL'
        ? await (this.options.oomKilled ?? kernelOomKilled)(
            entry.pid,
            entry.spawnedAt ?? entry.registeredAt
          )
        : false
    await this.stopTap(entry, exit, outputTail, oomKilled)
    // Only workers owe a report; a root session ending needs none.
    const owesReport =
      entry.managed || !!entry.parentExecutionId || !!entry.briefId
    const workerReport =
      executionId && owesReport
        ? earlyFailure
          ? this.workerReport((await api?.reports(executionId)) ?? null)
          : await this.awaitWorkerReport(executionId)
        : null
    const session = executionId
      ? ((await api?.session(executionId)) ?? null)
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
      entry.launch?.reportPath && !entry.reportReadyAt
        ? await stat(entry.launch.reportPath).then(
            () => ({ path: entry.launch!.reportPath!, exited: true }),
            () => null
          )
        : null
    this.reportWatch.delete(entry.id)
    if (this.stopped) return
    const classification: ExitClassification = classifyExit({
      exitCode: exit.code,
      signal: exit.signal,
      exitKnown: exit.known,
      connected:
        this.connected.has(entry.id) ||
        workerReport !== null ||
        session?.processStatus === 'connected' ||
        session?.processStatus === 'running',
      observerRefused: Boolean(entry.observerRefused),
      diedDuringStartup:
        !this.sawHarnessEvent.has(entry.id) &&
        exit.at - (entry.spawnedAt ?? entry.registeredAt) <=
          this.timing.startupWindowMs &&
        ((exit.code !== null && exit.code !== 0) || exit.signal !== null),
      managed: entry.managed,
      outputTail: outputTail ?? '',
      reportResult: workerReport?.result ?? null,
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
    const startupEvidence = this.startupEvidence.get(entry.id)
    if (
      startupEvidence &&
      (startupEvidence.class === 'quota' || startupEvidence.class === 'auth') &&
      !workerReport &&
      exit.cause === 'exit'
    ) {
      classification.endReason =
        startupEvidence.class === 'auth' ? 'auth' : 'usage-limit'
      classification.endClass =
        startupEvidence.class === 'auth' ? 'auth' : 'quota'
      classification.outcome = 'failed'
      classification.endDetail = startupEvidence.evidence
      if (startupEvidence.class === 'quota')
        classification.quota = {
          limitText: startupEvidence.evidence,
          resetAt: startupEvidence.resetsAt ?? null,
          bucket: startupEvidence.bucket,
          windowKind: startupEvidence.windowKind,
          windowInferred: startupEvidence.windowInferred,
        }
    }
    if (
      entry.launch?.tap &&
      classification.endClass === 'crash' &&
      !classification.modelError
    ) {
      classification.endDetail = exit.signal
        ? `Ended by ${exit.signal}.`
        : exit.code === null
          ? 'The worker process failed to start.'
          : `Exited with code ${exit.code}.`
    }
    if (
      entry.managed &&
      !workerReport &&
      exit.cause === 'exit' &&
      exit.at - (entry.spawnedAt ?? entry.registeredAt) <= 90_000 &&
      !classification.modelError &&
      (classification.endReason === 'usage-limit' ||
        classification.endReason === 'auth') &&
      this.options.onStartupFailure &&
      (await this.options.onStartupFailure(
        entry,
        classification,
        outputTail ?? ''
      ))
    )
      return
    if (classification.endClass === 'ok' && !classification.modelError) {
      await this.recordModelStarted(entry)
    }
    let reportId = workerReport?.id ?? null
    const ownedElsewhere = await this.ownedByOtherProcess(entry, session)
    if (executionId && !ownedElsewhere) {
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
      if (owesReport && !workerReport) {
        const harness =
          (entry.nativeRef && parseNativeRef(entry.nativeRef)?.harness) ||
          entry.launch?.profile ||
          entry.launch?.command[0] ||
          'the harness'
        await outbox.enqueue(
          `report:daemon:recovery:${executionId}`,
          executionId,
          {
            kind: 'report',
            body: buildRecoveryReport({
              executionId,
              classification,
              exit,
              harness,
              durationMs: exit.at - (entry.spawnedAt ?? entry.registeredAt),
              lastActivity: session ? lastActivity(session) : null,
              changes,
              scope,
              sharedTree: entry.sharedTree,
              outputTail: entry.launch?.tap
                ? 'Harness output stays on the machine; live capture sends metadata only.'
                : outputTail,
            }),
          }
        )
      }
      const artifacts = await this.options
        .sessionArtifacts?.(entry, session)
        .catch(() => null)
      const leftoverProcesses = exit.leftoverProcessesStopped
      const leftoverNote = leftoverProcesses?.length
        ? formatLeftoverProcessesNote(leftoverProcesses)
        : null
      const baseEndDetail =
        classification.quota?.limitText ?? classification.endDetail
      const finalEndDetail = leftoverNote && classification.endClass !== 'quota' && classification.endClass !== 'auth'
        ? baseEndDetail
          ? `${baseEndDetail} ${leftoverNote}`
          : leftoverNote
        : baseEndDetail
      const metadata: Record<string, unknown> = {
        ...(artifacts ?? {}),
        ...(leftoverProcesses?.length
          ? {
              leftoverProcessesStopped: leftoverProcesses,
              leftoverProcessesNote: leftoverNote,
            }
          : {}),
      }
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
            endDetail: finalEndDetail,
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
              run: entry.launch?.runId ?? executionId,
              machine: this.options.machineLabel ?? this.options.machineId,
              cwd: entry.cwd,
              changedFiles: changes?.paths.length ?? 0,
              reportWritten: !!workerReport || !!reportReady,
              outputTail: entry.launch?.tap ? '' : (outputTail ?? ''),
              attempts: entry.startupAttempts,
              leftoverProcesses,
            }),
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
      reportId =
        reportId ?? this.state.entries[entry.id]?.recoveryReportId ?? null
      // The server also finalizes; end the session only while it is still open.
      if (session && session.endedAt === null && session.state !== 'ended')
        await outbox.enqueue(`end:${executionId}`, executionId, {
          kind: 'end-session',
          body: {
            outcome: classification.outcome,
            summary: classification.endReason
              ? formatEndReason(classification.endReason, finalEndDetail)
              : (leftoverNote ?? 'Process ended'),
            ...(classification.endReason
              ? { endReason: classification.endReason }
              : {}),
            ...(finalEndDetail ? { endDetail: finalEndDetail } : {}),
            changedPaths: (changes?.paths ?? []).slice(0, 500),
          },
        })
      await outbox.flush()
      // After the report and end of session, so a slow transcript never delays them.
      await this.usageCaptureState(entry.id).running
      await this.captureUsage(entry, session)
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
        ...((classification.endClass === 'auth' || classification.endClass === 'quota') && refusalDetail
          ? { endDetail: refusalDetail } : {}),
        reportId,
      },
    })
    this.options.log(
      `finalized ${entry.id}: ${classification.runtimeStatus} ${classification.endReason ?? ''}`
    )
    if (entry.pid) await removePidEntry(this.options.homeDir, entry.pid)
    this.children.delete(entry.id)
    this.startupEvidence.delete(entry.id)
    this.modelRecorded.delete(entry.id)
    this.intents.delete(entry.id)
    this.notify(this.state.entries[entry.id]!)
    void this.admitQueued()
    if (entry.managed && this.options.onManagedExit) {
      await this.options
        .onManagedExit(entry, classification, outputTail ?? '')
        .catch((error) => {
          this.options.log(
            `warning: onManagedExit failed for ${entry.id}: ${error instanceof Error ? error.message : String(error)}`
          )
        })
    }
  }

  /** Records the id of a delivered recovery report. */
  async onDelivered(op: QueuedOp, result: Extract<Delivery, { ok: true }>) {
    if (op.kind !== 'report' || !result.reportId) return
    const entry = this.byExecution(op.executionId)
    if (entry)
      await this.record({
        type: 'report.recovery_submitted',
        id: entry.id,
        patch: { recoveryReportId: result.reportId },
      })
  }

  // --- queries ------------------------------------------------------------

  summary(entry: Entry): DaemonProcessSummary {
    return {
      executionId: entry.executionId,
      parentExecutionId: entry.parentExecutionId,
      nativeRef: entry.nativeRef,
      pid: entry.pid,
      managed: entry.managed,
      phase: entry.phase,
      cwd: entry.cwd,
      startedAt: entry.spawnedAt ?? entry.registeredAt,
      runtimeStatus: entry.runtimeStatus,
      ...(entry.observerRefused && entry.phase === 'running'
        ? { unobserved: true }
        : {}),
      endReason: entry.endReason,
      reportId: entry.reportId ?? entry.recoveryReportId,
    }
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
    const local = this.entries()
      .filter((entry) => parentId && entry.parentExecutionId === parentId)
      .map((entry) => this.summary(entry))
    const known = new Set(local.map((child) => child.executionId))
    const remote = parentId
      ? ((await this.options.api()?.session(parentId))?.children ?? [])
      : []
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

  private eventOf(entry: Entry): DaemonEvent {
    return {
      seq: entry.seq!,
      executionId: entry.executionId,
      parentExecutionId: entry.parentExecutionId,
      runtimeStatus: entry.runtimeStatus!,
      endReason: entry.endReason,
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
    return event
  }

  /**
   * The next terminal event after `after`. Without `after`, a parent-wide wait
   * continues from the last event it returned in this daemon run.
   */
  nextEvent(params: EventsNextParams): Promise<DaemonEvent | null> {
    const cursorKey = params.parentExecutionId
    const after =
      params.after ??
      (cursorKey && !params.executionId ? this.consumed.get(cursorKey) : 0) ??
      0
    const matches = (entry: Entry) =>
      isTerminal(entry) &&
      entry.seq! > after &&
      (params.executionId
        ? entry.executionId === params.executionId
        : params.parentExecutionId
          ? entry.parentExecutionId === params.parentExecutionId
          : true)
    const advance = (event: DaemonEvent | null) => {
      if (event && cursorKey && !params.executionId)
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
    return new Promise((resolve) => {
      const waiter: Waiter = {
        filter: matches,
        any: Boolean(params.any),
        after,
        resolve: (event) => resolve(advance(event)),
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter)
          resolve(null)
        }, params.timeoutMs),
      }
      this.waiters.push(waiter)
    })
  }

  private async isUsageTrackingEnabled(projectId: string): Promise<boolean> {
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
    state.running = this.captureUsage(entry).finally(() => {
      state.running = null
    })
  }

  private usageCaptureState(entryId: string) {
    let state = this.usageCaptures.get(entryId)
    if (!state) {
      state = { running: null, transcriptPath: null, posted: 0 }
      this.usageCaptures.set(entryId, state)
    }
    return state
  }

  private async captureUsage(
    entry: Entry,
    existingSession?: AgentSession | null
  ): Promise<void> {
    const executionId = entry.executionId
    if (!executionId) return
    const state = this.usageCaptureState(entry.id)
    try {
      const api = this.options.api()
      const session =
        existingSession ?? (await api?.session(executionId)) ?? null
      if (!session?.projectId) return

      const trackingOn = await this.isUsageTrackingEnabled(session.projectId)
      if (!trackingOn) return

      const identity = identifySession(entry)
      if (!identity) return

      const isCodex =
        identity.harness === 'codex' || identity.harness === 'codex-cli'
      const isClaude =
        identity.harness === 'claude' || identity.harness === 'claude-code'
      if (!isCodex && !isClaude) return

      state.transcriptPath ??= await findTranscript(
        this.options.homeDir,
        identity.harness,
        identity.nativeSessionId
      )
      const transcriptPath = state.transcriptPath
      if (!transcriptPath) return

      const content = await readFile(transcriptPath, 'utf8').catch(() => null)
      if (!content) return

      const fingerprint = buildFingerprint(
        this.options.machineId,
        identity.harness,
        dirname(transcriptPath)
      )

      let observations: HistoryUsageObservation[] = []
      let limits: LimitInput[] = []

      if (isCodex) {
        const parsed = readCodexRollout(content, {
          sessionId: identity.nativeSessionId,
          fallbackModel: session.identity.model.value ?? undefined,
          machineId: this.options.machineId,
          accountRef:
            entry.launch?.accountRef ?? entry.launch?.usageAccount ?? 'codex',
          fingerprint,
          harnessKey: 'codex',
        })
        observations = parsed.observations
        limits = parsed.limits
      } else if (isClaude) {
        const parsed = readClaudeSession(content, {
          sessionId: identity.nativeSessionId,
          fingerprint,
          harnessKey: 'claude-code',
        })
        observations = parsed.observations
      }

      // Only readings after the ones already posted are sent; the server also dedupes.
      const fresh = observations.slice(state.posted)
      if (fresh.length > 0) {
        const lastEventId = fresh[fresh.length - 1]!.sourceEventId
        const lastSha1 = createHash('sha1').update(lastEventId).digest('hex')
        const chunks: HistoryUsageObservation[][] = []
        for (let i = 0; i < fresh.length; i += 500) {
          chunks.push(fresh.slice(i, i + 500))
        }
        const baseKey = `usage:${executionId}:${lastSha1}`
        for (let k = 0; k < chunks.length; k++) {
          const key = chunks.length > 1 ? `${baseKey}#${k + 1}` : baseKey
          await this.options.outbox.enqueue(key, executionId, {
            kind: 'usage',
            body: { observations: chunks[k] },
          })
        }
        state.posted = observations.length
      }

      if (limits.length > 0) {
        const observedAt = limits[0]!.observedAt
        const limitKey = `limits:${this.options.machineId}:${observedAt}`
        await this.options.outbox.enqueue(limitKey, executionId, {
          kind: 'limits',
          body: { snapshots: limits },
        })
      }
    } catch (error) {
      this.options.log(`usage capture failed for ${entry.id}: ${String(error)}`)
    }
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
