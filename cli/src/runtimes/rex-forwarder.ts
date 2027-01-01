import type { DaemonApi } from '../daemon/api.js'
import { LAUNCH_SETTLE_MS } from '../daemon/exit-reasons.js'
import { lastToolMessage } from '../daemon/recovery-report.js'
import { redactSecrets } from '../daemon/redact.js'
import {
  createLaunchTap,
  type LaunchTap,
  type LaunchTapRuntime,
} from '../daemon/launch-tap.js'
import { endedWithReportsUnknown } from '../daemon/classify.js'
import {
  readWorkerReport,
  REPORT_POLL_MS,
  REPORT_WAIT_MS,
  submitWorkerFileReport,
  type WorkerReportRead,
} from '../daemon/report-fallback.js'
import type { ReportFileState } from '../daemon/worker-file-report.js'
import {
  captureUsage,
  createUsageCaptureState,
  type UsageCaptureState,
} from '../daemon/usage-capture.js'
import {
  readLaunchRecord,
  removeLaunchRecord,
  workerCredentialSchema,
  type WorkerCredential,
} from '../daemon/launch/launch-record.js'
import { startDelegationRefresh } from '../daemon/credential-refresh.js'
import type { LaunchProjectsClient } from '../projects.js'
import { createCodexStreamParser } from '../daemon/taps/codex-stream.js'
import { USAGE_READ_MS } from '../daemon/heartbeat.js'
import { configFolderEnv } from '../daemon/session-artifacts.js'
import type { LaunchTapParams } from '@876/projects/agent-daemon'
import { formatNativeRef, parseNativeRef } from '@876/projects/agent-lineage'
import type { ObserverTokens } from '../daemon/taps/observer-tokens.js'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { sanitizeActivityText } from '@876/projects/agent-activity'
import type { ExecutionExitClass } from '@876/projects'
import type {
  RuntimeAdmission,
  RuntimeAdmissionTracker,
} from '../daemon/admission-board.js'
import type { Outbox } from '../daemon/outbox.js'
import { formatLeftoverProcessesList } from '../daemon/notices.js'
import type { StoppedLeftoverProcess } from '../daemon/state.js'
import {
  RexClient,
  RexServerRestarted,
  type RexBlock,
  type RexEvent,
  type RexExit,
  type RexVersion,
} from './rex-client.js'
import { supportedRex, unsupportedRexMessage } from './rex-config.js'

const executionLabel = /^(?:agex_|offline-)[a-zA-Z0-9_-]+(?:#\d+)?$/
const baseExecutionId = (label: string) => label.replace(/#\d+$/, '')
/**
 * The block ref from a block's `REX_BLOCK` value, which Rex shells may export
 * with or without the `block:` prefix; null when it is not a block id.
 */
export function rexBlockRef(value: string): string | null {
  const trimmed = value.trim().toLowerCase()
  const id = trimmed.startsWith('block:') ? trimmed.slice(6) : trimmed
  return /^[a-f0-9-]+$/.test(id) && /[a-f0-9]/.test(id) ? `block:${id}` : null
}
/** A label without a suffix is attempt 1. */
const executionAttempt = (label: string): number => {
  const match = /#(\d+)$/.exec(label)
  return match ? Number(match[1]) : 1
}
const trackedSchema = z.object({
  executionId: z.string(),
  attempt: z.number().int().positive().default(1),
  pid: z.number().int().positive().nullable(),
  label: z.string(),
  terminal: z.boolean(),
  cancelled: z.boolean().optional(),
  stopReason: z.enum(['cancelled', 'max-runtime']).optional(),
  cancelReason: z.string().optional(),
  startedAt: z.number().optional(),
  deadlineAt: z.number().optional(),
  cwd: z.string().optional(),
  reportPath: z.string().nullable().optional(),
  /** The report file as it was before the worker started, null for none. */
  reportFileBefore: z
    .object({ ino: z.number(), size: z.number(), sha256: z.string() })
    .nullable()
    .optional(),
  /** The end as first seen, while the worker's reports cannot be read. */
  ending: z
    .object({
      at: z.number(),
      detail: z.string(),
      exit: z
        .object({ exit_code: z.number().int(), error: z.string().optional() })
        .optional(),
    })
    .optional(),
  harness: z.string().optional(),
  accountRef: z.string().nullable().optional(),
  usageAccount: z.string().nullable().optional(),
  nativeRef: z.string().nullable().optional(),
  /** The launch's own tool folders, never its credentials. */
  installEnv: z.record(z.string(), z.string()).optional(),
  /** The tool folder that a hook reported for a session started by hand. */
  configDir: z.string().optional(),
  /** Of a recipe launch; revoked when its worker ends. */
  telemetryCredentialId: z.string().optional(),
  /** The worker's delegation token, renewed here until the worker ends. */
  credential: workerCredentialSchema.optional(),
  tap: z
    .object({
      harness: z.string(),
      harnessVersion: z.string().nullable(),
      organizationId: z.string(),
      projectId: z.string().nullable(),
      level: z.enum(['off', 'lifecycle', 'tool-metadata']),
      nativeSessionId: z.string().optional(),
    })
    .optional(),
})
const stateSchema = z.object({
  instance: z.string().optional(),
  tracked: z.record(z.string(), trackedSchema),
  registrations: z.record(z.string(), z.string()),
  deadlines: z.record(z.string(), z.number()).default({}),
})
type Tracked = z.infer<typeof trackedSchema>
/** The tool's own session behind a block that a hook registered. */
export type RexSession = { nativeRef?: string; configDir?: string }
export type RexAdmissionMetadata = {
  key: string
  runId: string
  parentExecutionId: string
  briefId: string
  memoryMb: number
  after: string[]
  join: boolean
}
type RexQuotaEvent = { at: number; resetsAt?: number }
export type RexLaunchMetadata = Partial<RexAdmissionMetadata> & {
  cwd?: string
  reportPath?: string | null
  reportFileBefore?: ReportFileState | null
  harness?: string | null
  model?: string | null
  accountRef?: string | null
  usageAccount?: string | null
  nativeRef?: string | null
  tap?: LaunchTapParams
  tapRuntime?: LaunchTapRuntime
  credential?: WorkerCredential
}
export type RexFacts = {
  kind: 'rex'
  version: string
  apiRevision: number
  healthy: boolean
}

function hasAdmission(
  metadata: RexLaunchMetadata | undefined
): metadata is RexLaunchMetadata & RexAdmissionMetadata {
  return typeof metadata?.key === 'string'
}

/** What the forwarder knows about a worker that ended; the daemon classifies it. */
export type RexTerminal = {
  exitCode: number | null
  signal: string | null
  /** Why the worker failed, the stop reason or the restart note. */
  terminationReason: string | null
  stopReason?: 'cancelled' | 'max-runtime'
  /** Rex ended without a status: the worker's end was not observed. */
  lost: boolean
  /** The end of what a failed worker printed, secrets redacted; else empty. */
  outputTail: string
  durationMs: number
  /** Whether the worker filed a report; `unreadable` when that is not known. */
  report: WorkerReportRead['state']
  /** It ended within the launch window: it never started. */
  startup: boolean
}

/** Why a worker failed, read from its block before that closes. */
type WorkerFailure = {
  /** The last message of its tool, or how it ended when there is none. */
  detail: string
  /** How it ended, then that message, so that no output reads as an end reason. */
  reason: string
  outputTail: string
  /** It ended within the launch window: it never started. */
  startup: boolean
}

/** Rex's own words for a failed exit; its `exit status <n>` says nothing. */
const rexError = (exit: RexExit | undefined): string | null =>
  exit?.error && !/^exit status -?\d+$/.test(exit.error) ? exit.error : null

const exitSignal = (exit: RexExit | undefined): string | null =>
  exit?.error?.startsWith('signal: ') ? exit.error.slice(8) : null

const exitText = (exit: RexExit): string =>
  rexError(exit) ?? `Exited with code ${exit.exit_code}`

type ForwarderApi = Pick<
  DaemonApi,
  'reports' | 'session' | 'usageTrackingEnabled' | 'activity'
>

type Options = {
  /** A recipe block that ends this soon without a report never started; 0 disables. */
  failedLaunchMs?: number
  client: Pick<
    RexClient,
    | 'version'
    | 'server'
    | 'list'
    | 'inspect'
    | 'process'
    | 'events'
    | 'terminalOutput'
    | 'endedOutput'
    | 'close'
  >
  outbox: Pick<Outbox, 'enqueue'>
  api?: (() => ForwarderApi | null) | null | ForwarderApi
  /** Renews a worker's delegation token with the daemon's own credential. */
  refreshDelegationToken?: LaunchProjectsClient['refreshDelegationToken']
  machineId: string
  homeDir?: string
  launchTap?: typeof createLaunchTap
  observerTokens?: ObserverTokens
  revokeObserverCredential?: (credentialId: string) => Promise<void>
  delegations?: ReadonlyMap<string, { metadataRecorded: boolean }>
  stateFile?: string
  registrations?: () => Promise<
    ReadonlyArray<readonly [string, string, RexSession?]>
  >
  closeExited?: boolean
  onTerminal?: (executionId: string, terminal: RexTerminal) => Promise<void>
  /** Stops what a recipe worker left running, after the grace period. */
  sweepLeftovers?: (
    pid: number,
    maxAgeSeconds: number | null
  ) => Promise<StoppedLeftoverProcess[]>
  admission?: RuntimeAdmissionTracker
  onModelTurnSucceeded?: (entry: Tracked, observedAt: number) => Promise<void>
  onQuotaExhausted?: (entry: Tracked, event: RexQuotaEvent) => Promise<void>
  log: (message: string) => void
  now?: () => number
  bootTimeMs?: () => Promise<number | null>
  reconcileMs?: number
  retryMs?: number
  reportPollMs?: number
}

async function hostBootTimeMs(): Promise<number | null> {
  const stat = await readFile('/proc/stat', 'utf8').catch(() => '')
  const match = /^btime\s+(\d+)$/m.exec(stat)
  return match ? Number(match[1]) * 1000 : null
}

/** The longest delay that a timer takes. */
const MAX_TIMER_MS = 2 ** 31 - 1

/** Observes Rex-owned processes. All Projects mutations are queued durably. */
export class RexForwarder {
  private tracked = new Map<string, Tracked>()
  // Retain the first deadline even when Rex removes a previous attempt's block.
  private deadlines = new Map<string, number>()
  private registrations = new Map<string, string>()
  /** By block, for the execution that the block is registered for. */
  private readonly sessions = new Map<string, RexSession>()
  /** Executions whose last read is done although their block still runs. */
  private readonly usageDone = new Set<string>()
  private readonly lastReads = new Map<string, Promise<void>>()
  private readonly nextUsageRead = new Map<string, number>()
  private admissions = new Map<string, RuntimeAdmission>()
  private launches = new Map<string, RexLaunchMetadata>()
  private instance?: string
  private factsValue?: RexFacts
  private serial = Promise.resolve()
  private warned = new Set<string>()
  private controller = new AbortController()
  private task?: Promise<void>
  private initialized = false
  private readonly taps = new Map<string, LaunchTap>()
  private readonly tapTasks = new Map<string, Promise<void>>()
  private readonly tapStreams = new Map<string, AbortController>()
  private readonly launchTaps = new Map<string, LaunchTapRuntime>()
  private readonly observersByRef = new Map<string, string>()
  private readonly usageCaptures = new Map<string, UsageCaptureState>()
  /** By block: what stops the renewal of its worker's access. */
  private readonly renewals = new Map<string, () => Promise<void>>()
  private readonly deadlineTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >()
  private readonly endTimers = new Map<string, NodeJS.Timeout>()
  /** When a kind of event fault was last logged. */
  private readonly eventFaults = new Map<string, number>()

  constructor(private readonly options: Options) {}
  get facts() {
    return this.factsValue
  }

  runningCount(): number {
    return this.running().length
  }

  running(): ReadonlyArray<{
    key: string
    executionId: string
    pid: number | null
    startTime: null
  }> {
    return [...this.tracked.values()]
      .filter((entry) => !entry.terminal)
      .map((entry) => ({
        key: entry.executionId,
        executionId: entry.executionId,
        pid: entry.pid,
        startTime: null,
      }))
  }

  private queue<T>(work: () => Promise<T>) {
    const next = this.serial.then(work)
    this.serial = next.then(
      () => {},
      () => {}
    )
    return next
  }

  private async load() {
    if (this.initialized) return
    if (this.options.stateFile) {
      try {
        const state = stateSchema.parse(
          JSON.parse(await readFile(this.options.stateFile, 'utf8'))
        )
        this.instance = state.instance
        this.tracked = new Map(Object.entries(state.tracked))
        this.registrations = new Map(Object.entries(state.registrations))
        this.deadlines = new Map(Object.entries(state.deadlines))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    this.initialized = true
    // Renewals and deadlines go on after a restart, also while Rex is away.
    for (const [ref, entry] of this.tracked) this.watch(ref, entry)
  }

  private now() {
    return this.options.now?.() ?? Date.now()
  }

  /** Keeps a worker's access and holds it to its longest runtime. */
  private watch(ref: string, entry: Tracked) {
    if (entry.terminal || entry.ending || this.controller.signal.aborted) return
    this.watchDeadline(ref, entry)
    this.renewAccess(ref, entry)
  }

  private watchDeadline(ref: string, entry: Tracked) {
    if (entry.deadlineAt === undefined || this.deadlineTimers.has(ref)) return
    const timer = setTimeout(
      () => {
        this.deadlineTimers.delete(ref)
        void this.queue(async () => {
          const current = this.tracked.get(ref)
          if (!current || current.terminal || current.ending) return
          // A wait longer than one timer is taken up again.
          if ((current.deadlineAt ?? 0) > this.now())
            return this.watchDeadline(ref, current)
          await this.stopWorker(ref, current, 'max-runtime')
        }).catch((error) =>
          this.options.log(`Rex deadline stop failed: ${String(error)}`)
        )
      },
      Math.min(MAX_TIMER_MS, Math.max(0, entry.deadlineAt - this.now()))
    )
    timer.unref?.()
    this.deadlineTimers.set(ref, timer)
  }

  private renewAccess(ref: string, entry: Tracked) {
    const { credential, executionId, deadlineAt } = entry
    const refreshDelegationToken = this.options.refreshDelegationToken
    if (!credential || !refreshDelegationToken || this.renewals.has(ref)) return
    if (deadlineAt !== undefined && deadlineAt <= this.now()) return
    this.renewals.set(
      ref,
      startDelegationRefresh(
        { refreshDelegationToken },
        credential.tokenId,
        credential.createdByExecutionId,
        credential.ttlSeconds,
        credential.expiresAt,
        {
          push: (message) => {
            this.options.log(`${executionId}: ${message}`)
            return 0
          },
        },
        {
          onRenewed: (expiresAt) => {
            credential.expiresAt = expiresAt
            void this.queue(() => this.save()).catch((error) =>
              this.options.log(`Rex state save failed: ${String(error)}`)
            )
          },
          onEnding: (expiresAt) => {
            void this.reportAccessEnding(executionId, expiresAt).catch(
              (error) =>
                this.options.log(
                  `Access notice of ${executionId} failed: ${String(error)}`
                )
            )
          },
        }
      )
    )
  }

  /** Puts on the session when the access of its worker ends. */
  private async reportAccessEnding(executionId: string, expiresAt: number) {
    const at = new Date(expiresAt * 1000).toISOString()
    const text = `Access of this worker ends at ${at}: it could not be renewed.`
    this.options.log(`${executionId}: ${text}`)
    if (await this.hasEnded(executionId)) return
    await this.resolveApi()?.activity?.(executionId, text, false)
  }

  private stopRenewal(ref: string) {
    void this.renewals.get(ref)?.()
    this.renewals.delete(ref)
  }

  private unwatch(ref: string) {
    clearTimeout(this.deadlineTimers.get(ref))
    this.deadlineTimers.delete(ref)
    this.stopRenewal(ref)
  }

  private async save() {
    const file = this.options.stateFile
    if (!file) return
    const tmp = file + '.tmp'
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    await writeFile(
      tmp,
      JSON.stringify({
        instance: this.instance,
        tracked: Object.fromEntries(this.tracked),
        registrations: Object.fromEntries(this.registrations),
        deadlines: Object.fromEntries(this.deadlines),
      }),
      { mode: 0o600 }
    )
    await rename(tmp, file)
  }

  register(rawBlockRef: string, executionId: string, session?: RexSession) {
    return this.queue(async () => {
      await this.load()
      const blockRef = rexBlockRef(rawBlockRef)
      if (!executionLabel.test(executionId) || !blockRef) return
      this.setRegistration(blockRef, executionId, session)
      await this.save()
      await this.followRegistration(blockRef)
      if (this.facts?.healthy)
        await this.adopt(await this.options.client.inspect(blockRef))
    })
  }

  private setRegistration(
    blockRef: string,
    executionId: string,
    session: RexSession | undefined
  ) {
    const id = baseExecutionId(executionId)
    if (this.registrations.get(blockRef) !== id) this.sessions.delete(blockRef)
    this.registrations.set(blockRef, id)
    if (session) this.sessions.set(blockRef, session)
  }

  /**
   * Keeps the session of a block started by hand. When its execution has ended
   * and the same terminal runs another one, the old one gets its last read and
   * the block follows the new one.
   */
  private async followRegistration(ref: string) {
    const entry = this.tracked.get(ref)
    const executionId = this.registrations.get(ref)
    if (!entry || entry.terminal || !executionId) return
    if (entry.executionId === executionId) {
      if (!entry.nativeRef) Object.assign(entry, this.sessions.get(ref))
      return
    }
    if (executionLabel.test(entry.label)) return
    if (!(await this.hasEnded(entry.executionId))) return
    if (await this.hasEnded(executionId)) return
    await this.captureUsage(entry)
    await this.recordStarted(ref, executionId, entry.label, entry.pid)
  }

  private async hasEnded(executionId: string): Promise<boolean> {
    const session = await this.resolveApi()
      ?.session(executionId)
      .catch(() => null)
    return Boolean(
      session && (session.endedAt != null || session.state === 'ended')
    )
  }

  cancel(executionId: string, reason?: string): Promise<boolean> {
    return this.queue(async () => {
      await this.load()
      const match = [...this.tracked].find(
        ([, entry]) =>
          !entry.terminal && baseExecutionId(entry.executionId) === executionId
      )
      if (!match) return false

      const [ref, entry] = match
      await this.stopWorker(ref, entry, 'cancelled', reason)
      return true
    })
  }

  private async stopWorker(
    ref: string,
    entry: Tracked,
    reason: 'cancelled' | 'max-runtime',
    detail?: string
  ) {
    entry.stopReason = reason
    entry.cancelReason = detail
    if (reason === 'max-runtime') this.stopRenewal(ref)
    try {
      await this.options.client.close(ref)
    } catch (error) {
      this.options.log(`Rex block close failed: ${String(error)}`)
      // A worker past its runtime may still run: the next pass tries again,
      // and it is not reported as stopped before that.
      if (reason === 'max-runtime') return
    }
    await this.terminal(ref, entry)
  }

  /** The launcher already queried the child immediately after creation. Persist
   * that identity so a restored shell cannot be mistaken for this worker. */
  recordLaunch(
    blockRef: string,
    executionId: string,
    pid: number | null,
    deadlineAtOrMetadata?: number | RexLaunchMetadata,
    maybeMetadata?: RexLaunchMetadata
  ) {
    return this.queue(async () => {
      await this.load()
      if (!executionLabel.test(executionId)) return
      const deadlineAt =
        typeof deadlineAtOrMetadata === 'number'
          ? deadlineAtOrMetadata
          : undefined
      const metadata =
        typeof deadlineAtOrMetadata === 'object'
          ? deadlineAtOrMetadata
          : maybeMetadata
      const launch = metadata
      const id = baseExecutionId(executionId)
      if (deadlineAt !== undefined && !this.deadlines.has(id))
        this.deadlines.set(id, deadlineAt)
      if (hasAdmission(launch)) this.launches.set(blockRef, launch)
      const entry = this.tracked.get(blockRef)
      if (entry) {
        if (hasAdmission(launch) && !this.admissions.has(blockRef))
          await this.claimAdmission(launch, blockRef, pid ?? entry.pid)
        // A created event can arrive before the launcher records its deadline.
        let changed = false
        if (entry.deadlineAt === undefined && this.deadlines.has(id)) {
          entry.deadlineAt = this.deadlines.get(id)
          changed = true
        }
        if (metadata) {
          if (metadata.cwd && entry.cwd !== metadata.cwd) {
            entry.cwd = metadata.cwd
            changed = true
          }
          if (
            metadata.reportPath !== undefined &&
            entry.reportPath !== metadata.reportPath
          ) {
            entry.reportPath = metadata.reportPath ?? null
            entry.reportFileBefore = metadata.reportFileBefore
            changed = true
          }
          if (metadata.harness && entry.harness !== metadata.harness) {
            entry.harness = metadata.harness
            changed = true
          }
          if (
            metadata.accountRef !== undefined &&
            entry.accountRef !== metadata.accountRef
          ) {
            entry.accountRef = metadata.accountRef ?? null
            changed = true
          }
          if (
            metadata.usageAccount !== undefined &&
            entry.usageAccount !== metadata.usageAccount
          ) {
            entry.usageAccount = metadata.usageAccount ?? null
            changed = true
          }
          if (metadata.nativeRef && entry.nativeRef !== metadata.nativeRef) {
            entry.nativeRef = metadata.nativeRef
            changed = true
          }
          if (metadata.credential && !entry.credential) {
            entry.credential = metadata.credential
            changed = true
          }
          if (
            metadata.tap &&
            JSON.stringify(entry.tap) !== JSON.stringify(metadata.tap)
          ) {
            entry.tap = metadata.tap
            changed = true
          }
          if (metadata.tapRuntime) {
            this.launchTaps.set(blockRef, metadata.tapRuntime)
            const installEnv = configFolderEnv(metadata.tapRuntime.installEnv)
            if (
              Object.keys(installEnv).length > 0 &&
              JSON.stringify(entry.installEnv) !== JSON.stringify(installEnv)
            ) {
              entry.installEnv = installEnv
              changed = true
            }
          }
        }
        if (changed && !entry.terminal)
          await this.sendStarted(blockRef, entry, true)
        if (!entry.terminal && entry.tap && !this.taps.has(blockRef))
          this.startLaunchTap(blockRef, entry)
        if (changed) await this.save()
        this.watch(blockRef, entry)
        if (entry.terminal || !pid) return
        if (entry.pid && entry.pid !== pid) {
          await this.terminal(
            blockRef,
            entry,
            undefined,
            'Rex restored a fresh shell'
          )
        } else if (!entry.pid) {
          entry.pid = pid
          await this.send(blockRef, entry, 'pid', { pid })
          await this.save()
        }
        return
      }
      await this.recordStarted(blockRef, id, executionId, pid, metadata)
    })
  }

  private async recordStarted(
    ref: string,
    executionId: string,
    label: string,
    pid: number | null,
    metadata?: RexLaunchMetadata
  ) {
    const attempt = executionAttempt(label)
    const entry: Tracked = {
      executionId: baseExecutionId(executionId),
      attempt,
      label,
      pid,
      terminal: false,
      startedAt: this.options.now?.() ?? Date.now(),
      deadlineAt: this.deadlines.get(baseExecutionId(executionId)),
      ...(metadata?.cwd ? { cwd: metadata.cwd } : {}),
      ...(metadata && 'reportPath' in metadata
        ? {
            reportPath: metadata.reportPath ?? null,
            reportFileBefore: metadata.reportFileBefore,
          }
        : {}),
      ...(metadata?.harness ? { harness: metadata.harness } : {}),
      ...(metadata && 'accountRef' in metadata
        ? { accountRef: metadata.accountRef ?? null }
        : {}),
      ...(metadata && 'usageAccount' in metadata
        ? { usageAccount: metadata.usageAccount ?? null }
        : {}),
      ...(metadata?.nativeRef ? { nativeRef: metadata.nativeRef } : {}),
      ...(metadata?.tap ? { tap: metadata.tap } : {}),
      ...(metadata?.credential ? { credential: metadata.credential } : {}),
      ...(this.registrations.get(ref) === baseExecutionId(executionId)
        ? this.sessions.get(ref)
        : {}),
    }
    if (!metadata) await this.applyLaunchRecord(entry)
    if (metadata?.tapRuntime) {
      this.launchTaps.set(ref, metadata.tapRuntime)
      entry.installEnv = configFolderEnv(metadata.tapRuntime.installEnv)
    }
    this.tracked.set(ref, entry)
    // A later attempt of the same execution keeps the first deadline.
    if (
      entry.deadlineAt !== undefined &&
      !this.deadlines.has(entry.executionId)
    )
      this.deadlines.set(entry.executionId, entry.deadlineAt)
    await this.save()
    this.watch(ref, entry)
    if (hasAdmission(metadata)) await this.claimAdmission(metadata, ref, pid)
    await this.sendStarted(ref, entry)
    this.startLaunchTap(ref, entry)
    return entry
  }

  /** What the process that built a recipe left about its worker. */
  private async applyLaunchRecord(entry: Tracked) {
    const { homeDir } = this.options
    if (!homeDir || entry.harness || !executionLabel.test(entry.label)) return
    const record = await readLaunchRecord(homeDir, entry.executionId)
    if (record)
      Object.assign(entry, record, {
        nativeRef: entry.nativeRef ?? record.nativeRef,
      })
  }

  /**
   * A Codex worker of a recipe takes no session id from its launcher and has no
   * output tap, so its session is read from the first line that it printed.
   */
  private async learnNativeRef(entry: Tracked) {
    if (entry.nativeRef || entry.tap || entry.harness !== 'codex') return
    const ref = [...this.tracked].find(([, other]) => other === entry)?.[0]
    if (!ref || !executionLabel.test(entry.label)) return
    const parser = createCodexStreamParser({ cwd: entry.cwd ?? '' })
    const decoder = new TextDecoder()
    let buffered = ''
    try {
      for await (const output of this.options.client.terminalOutput(
        ref,
        AbortSignal.timeout(2000)
      )) {
        const lines = (
          buffered + decoder.decode(output.bytes, { stream: true })
        ).split(/[\r\n]+/)
        buffered = lines.pop() ?? ''
        for (const line of lines) {
          const id = parser.push(line).nativeSessionId
          if (id) {
            const nativeRef = formatNativeRef({
              harness: 'codex',
              nativeSessionId: id,
            })
            if (parseNativeRef(nativeRef)) entry.nativeRef = nativeRef
            return
          }
        }
        if (output.exitCode !== undefined) return
      }
    } catch {
      // A closed block gives no output, and a later read tries again.
    }
  }

  private async claimAdmission(
    launch: RexLaunchMetadata & RexAdmissionMetadata,
    blockRef: string,
    pid: number | null
  ) {
    const admission = await this.options.admission
      ?.claim({
        key: launch.key,
        runId: launch.runId,
        parentExecutionId: launch.parentExecutionId,
        briefId: launch.briefId,
        memoryMb: launch.memoryMb,
        after: launch.after,
        join: launch.join,
        accountRef: launch.accountRef ?? null,
      })
      .catch(() => null)
    if (!admission) return null
    this.admissions.set(blockRef, admission)
    if (admission.leaseId && pid)
      await this.acknowledgeAdmission(admission.key, admission.leaseId, pid)
    return admission
  }

  private async acknowledgeAdmission(
    key: string,
    leaseId: string,
    pid: number
  ) {
    await this.options.admission
      ?.acknowledge(key, leaseId, pid)
      .catch(() => undefined)
  }

  private async sendStarted(ref: string, entry: Tracked, replace = false) {
    const { label, pid, attempt, deadlineAt } = entry
    const launch = this.launches.get(ref)
    const model =
      launch?.model && launch.model !== 'default' ? launch.model : undefined
    const metadata = {
      ...(entry.tap
        ? {
            harness: {
              key: entry.tap.harness,
              ...(entry.tap.harnessVersion
                ? { version: entry.tap.harnessVersion }
                : {}),
            },
            ...(entry.accountRef
              ? { accountRef: entry.accountRef }
              : entry.usageAccount
                ? { account: entry.usageAccount }
                : {}),
          }
        : {}),
    }
    await this.send(
      ref,
      entry,
      'started',
      {
        provider: 'rex',
        ...(executionLabel.test(label) ? { authority: 'projects' } : {}),
        runtimeStatus: 'running',
        machineId: this.options.machineId,
        threadRef: ref,
        ...(pid ? { pid } : {}),
        ...(launch?.harness ? { harness: launch.harness } : {}),
        ...(model ? { model } : {}),
        metadata: {
          rexRef: ref,
          rexLabel: sanitizeActivityText(label) ?? '',
          rexAttempt: attempt,
          ...metadata,
          ...(deadlineAt !== undefined
            ? { deadlineAt: new Date(deadlineAt).toISOString() }
            : {}),
          ...(launch?.memoryMb ? { memoryMb: launch.memoryMb } : {}),
        },
      },
      replace
    )
  }

  private async send(
    ref: string,
    entry: Tracked,
    event: string,
    body: object,
    replace = false
  ) {
    await this.options.outbox.enqueue(
      'rex:' + ref + ':' + event,
      entry.executionId,
      { kind: 'runtime-update', body },
      replace
    )
  }

  private startLaunchTap(ref: string, entry: Tracked) {
    if (!this.options.launchTap || !entry.tap || !entry.cwd) return
    const tapRuntime = this.launchTaps.get(ref)
    const wrappedRuntime: LaunchTapRuntime | undefined = tapRuntime
      ? {
          ...tapRuntime,
          ...(tapRuntime.registerObserver
            ? {
                registerObserver: async (input) => {
                  const registered = await tapRuntime.registerObserver!(input)
                  if (registered && 'id' in registered) {
                    this.observersByRef.set(ref, registered.id)
                  }
                  return registered
                },
              }
            : {}),
        }
      : undefined
    const tap = this.options.launchTap({
      executionId: entry.executionId,
      entryId: ref,
      cwd: entry.cwd,
      homeDir: this.options.homeDir ?? '',
      file: '',
      outbox: this.options.outbox,
      now: () => this.options.now?.() ?? Date.now(),
      tap: entry.tap,
      ...(wrappedRuntime ? { tapRuntime: wrappedRuntime } : {}),
      ...(this.options.observerTokens
        ? { observerTokens: this.options.observerTokens }
        : {}),
      sink: {
        markObserverRefused: async (reason) => {
          this.options.log(
            `Rex observer refused for ${entry.executionId}: ${reason ?? 'unknown'}`
          )
        },
        markObserverRegistered: async (observerId) => {
          this.observersByRef.set(ref, observerId)
          tapRuntime?.setObserver?.(observerId)
        },
        onActivity: (atMs) => void atMs,
        onHarnessTotal: (tokens) => {
          this.usageCaptureState(entry.executionId).harnessTotalTokens = tokens
        },
        onUsage: (usage) => {
          this.usageCaptureState(entry.executionId).output.set(usage.id, usage)
        },
        onNativeRef: async (nativeRef) => {
          if (entry.nativeRef) return
          entry.nativeRef = nativeRef
          await this.save()
        },
        onModelTurnSucceeded: async (observedAt) => {
          await this.options.onModelTurnSucceeded?.(entry, observedAt)
        },
        onQuotaExhausted: async (event) => {
          await this.options.onQuotaExhausted?.(entry, event)
        },
      },
    })
    if (!tap) return
    this.taps.set(ref, tap)
    const stream = new AbortController()
    this.tapStreams.set(ref, stream)
    const task = (async () => {
      try {
        const decoder = new TextDecoder()
        for await (const output of this.options.client.terminalOutput(
          ref,
          stream.signal
        )) {
          if (output.bytes.length > 0) {
            await tap.feedText(decoder.decode(output.bytes, { stream: true }))
          }
          if (output.exitCode !== undefined) break
        }
        const tail = decoder.decode()
        if (tail) await tap.feedText(tail)
      } catch (error) {
        if (!stream.signal.aborted)
          this.options.log(
            `Rex output capture failed for ${ref}: ${String(error)}`
          )
      }
    })()
    this.tapTasks.set(ref, task)
  }

  private async stopLaunchTap(ref: string, entry: Tracked, exit?: RexExit) {
    const tap = this.taps.get(ref)
    if (tap) {
      this.taps.delete(ref)
      this.tapStreams.get(ref)?.abort()
      this.tapStreams.delete(ref)
      const task = this.tapTasks.get(ref)
      this.tapTasks.delete(ref)
      await task?.catch(() => {})
      await tap.flushText().catch(() => {})
      const exitCode = exit?.exit_code ?? null
      const endClass =
        exitCode === 0
          ? 'ok'
          : exitCode === -1
            ? 'killed'
            : exitCode !== null
              ? 'crash'
              : 'killed'
      await tap.close({ endClass, at: this.options.now?.() ?? Date.now() })
    }
    const tapRuntime = this.launchTaps.get(ref)
    this.launchTaps.delete(ref)
    const observerId = this.observersByRef.get(ref)
    this.observersByRef.delete(ref)
    if (!observerId) {
      tapRuntime?.onObserverCleared?.()
      return
    }
    const credentialId =
      this.options.observerTokens?.get(observerId)?.id ?? observerId
    await tapRuntime
      ?.revokeObserverCredential?.(credentialId)
      .catch((error) =>
        this.options.log(
          `Rex observer credential revoke failed for ${entry.executionId}: ${String(error)}`
        )
      )
    this.options.observerTokens?.forget(observerId)
  }

  private async endLaunchRecord(entry: Tracked) {
    if (entry.telemetryCredentialId)
      await this.options
        .revokeObserverCredential?.(entry.telemetryCredentialId)
        .catch((error) =>
          this.options.log(
            `Rex telemetry credential revoke failed for ${entry.executionId}: ${String(error)}`
          )
        )
    const { homeDir } = this.options
    if (!homeDir || !executionLabel.test(entry.label)) return
    // A restart leaves the record of the next attempt, with a token of its
    // own, before it closes this block.
    const record = await readLaunchRecord(homeDir, entry.executionId)
    const next = record?.credential?.tokenId
    if (next && next !== entry.credential?.tokenId) return
    await removeLaunchRecord(homeDir, entry.executionId)
  }

  private resolveApi() {
    if (!this.options.api) return null
    return typeof this.options.api === 'function'
      ? this.options.api()
      : this.options.api
  }

  /** What a recipe worker that failed without a report left behind. */
  private async readFailure(
    ref: string,
    entry: Tracked,
    exit: RexExit,
    endedAt: number,
    report: WorkerReportRead['state']
  ): Promise<WorkerFailure | null> {
    if (!executionLabel.test(entry.label) || report === 'filed') return null
    const window = this.options.failedLaunchMs ?? LAUNCH_SETTLE_MS
    const startup =
      report === 'none' &&
      entry.startedAt !== undefined &&
      endedAt - entry.startedAt < window
    if (exit.exit_code === 0 && !startup) return null

    const ended = exitText(exit)
    if (exit.exit_code === 0) {
      const detail = `${ended} without a report.`
      return { detail, reason: detail, outputTail: '', startup }
    }
    try {
      const outputTail = redactSecrets(
        await this.options.client.endedOutput(ref)
      )
      const message = lastToolMessage(outputTail)
      const detail =
        message ?? rexError(exit) ?? `${ended} without an error message.`
      return {
        detail,
        reason: message ? `${ended}: ${message}` : detail,
        // A quota or sign-in refusal in it starts a fallback, which a worker
        // that may have filed its report must not get.
        outputTail: report === 'none' ? outputTail : '',
        startup,
      }
    } catch (error) {
      const cause = redactSecrets(
        error instanceof Error ? error.message : String(error)
      ).slice(0, 200)
      this.options.log(`Rex output of ${ref} could not be read: ${cause}`)
      const detail = `${ended}. Its output could not be read: ${cause}`
      return { detail, reason: detail, outputTail: '', startup }
    }
  }

  private async submitReport(entry: Tracked, read: WorkerReportRead) {
    if (!entry.cwd || read.state === 'filed' || !this.options.api) return null
    return submitWorkerFileReport({
      outbox: this.options.outbox,
      executionId: entry.executionId,
      cwd: entry.cwd,
      reportPath: entry.reportPath,
      before: entry.reportFileBefore,
      reportsUnknown: read.state === 'unreadable',
    })
  }

  /** Tries the end again soon, without holding up the events of other blocks. */
  private decideLater(ref: string, entry: Tracked) {
    if (this.endTimers.has(ref) || this.controller.signal.aborted) return
    const timer = setTimeout(() => {
      this.endTimers.delete(ref)
      void this.queue(() => this.terminal(ref, entry)).catch((error) =>
        this.options.log(`Rex end of ${ref} failed: ${String(error)}`)
      )
    }, this.options.reportPollMs ?? REPORT_POLL_MS)
    timer.unref()
    this.endTimers.set(ref, timer)
  }

  private usageCaptureState(executionId: string): UsageCaptureState {
    let state = this.usageCaptures.get(executionId)
    if (!state) {
      state = createUsageCaptureState()
      this.usageCaptures.set(executionId, state)
    }
    return state
  }

  /** Reads on some heartbeats, so that a running session already has usage. */
  private scheduleUsageCapture(entry: Tracked) {
    const now = this.options.now?.() ?? Date.now()
    if (now < (this.nextUsageRead.get(entry.executionId) ?? 0)) return
    const state = this.usageCaptureState(entry.executionId)
    if (state.running) return
    this.nextUsageRead.set(entry.executionId, now + USAGE_READ_MS)
    state.running = this.readUsage(entry, state).finally(() => {
      state.running = null
    })
  }

  /** One read. A session started by hand can end before its terminal does. */
  private async readUsage(entry: Tracked, state: UsageCaptureState) {
    if (!executionLabel.test(entry.label)) {
      const ended = await this.hasEnded(entry.executionId)
      if (!ended) this.usageDone.delete(entry.executionId)
      else if (this.usageDone.has(entry.executionId)) return
      else {
        this.usageDone.add(entry.executionId)
        return this.runUsageCapture(entry, state, true)
      }
    }
    return this.runUsageCapture(entry, state, false)
  }

  /** The last read of an execution, once for repeated ends. */
  private captureUsage(entry: Tracked): Promise<void> {
    let read = this.lastReads.get(entry.executionId)
    if (!read) {
      read = this.finishUsage(entry).finally(() => {
        this.lastReads.delete(entry.executionId)
      })
      this.lastReads.set(entry.executionId, read)
    }
    return read
  }

  private async finishUsage(entry: Tracked) {
    const state = this.usageCaptureState(entry.executionId)
    await state.running
    await this.runUsageCapture(entry, state, true)
    this.usageCaptures.delete(entry.executionId)
    this.usageDone.delete(entry.executionId)
    this.nextUsageRead.delete(entry.executionId)
  }

  private async runUsageCapture(
    entry: Tracked,
    state: UsageCaptureState,
    final: boolean
  ) {
    const api = this.resolveApi()
    if (!api) return
    await this.learnNativeRef(entry)
    await captureUsage({
      deps: {
        api,
        outbox: this.options.outbox,
        homeDir: this.options.homeDir ?? '',
        machineId: this.options.machineId,
        log: this.options.log,
      },
      entry: {
        nativeRef: entry.nativeRef ?? null,
        launch: entry.harness
          ? {
              command: [],
              harness: entry.harness,
              accountRef: entry.accountRef,
              usageAccount: entry.usageAccount,
              installEnv: entry.installEnv,
            }
          : null,
        ...(entry.configDir ? { configDir: entry.configDir } : {}),
      },
      executionId: entry.executionId,
      state,
      final,
      hasOwnExecution: (nativeSessionId) =>
        [...this.tracked.values()].some(
          (other) =>
            other !== entry &&
            other.nativeRef != null &&
            parseNativeRef(other.nativeRef)?.nativeSessionId === nativeSessionId
        ),
      label: entry.executionId,
    })
  }

  private async terminal(
    ref: string,
    entry: Tracked,
    observedExit?: RexExit,
    observedDetail = 'Rex server restarted'
  ) {
    if (entry.terminal) return
    // The worker is gone, also when its end is only decided later.
    this.unwatch(ref)
    // While the reports cannot be read this comes back; the first account stays.
    const ending = (entry.ending ??= {
      at: this.options.now?.() ?? Date.now(),
      detail: observedDetail,
    })
    ending.exit ??= observedExit
    const { exit, detail, at: now } = ending
    const recipe = executionLabel.test(entry.label)
    const stopped = Boolean(entry.stopReason || entry.cancelled)
    // A stop that someone asked for needs no report to be understood.
    const read: WorkerReportRead =
      recipe && (!stopped || entry.reportPath)
        ? await readWorkerReport(this.resolveApi(), entry.executionId)
        : { state: 'none' }
    const unknown =
      read.state === 'unreadable' && Boolean(this.options.api) && !stopped
    if (
      unknown &&
      (this.options.now?.() ?? Date.now()) - ending.at < REPORT_WAIT_MS
    ) {
      if (!this.endTimers.has(ref))
        this.options.log(
          `reports of ${entry.executionId} could not be read; its end is decided later`
        )
      await this.save()
      this.decideLater(ref, entry)
      return
    }
    clearTimeout(this.endTimers.get(ref))
    this.endTimers.delete(ref)
    await this.stopLaunchTap(ref, entry, exit)
    await this.endLaunchRecord(entry)
    const fileReport = await this.submitReport(entry, read)
    const occurredAt = new Date(now).toISOString()
    const restartDetail = `${detail}; restart with eight76 restart --execution ${entry.executionId}`
    const stopReason =
      entry.stopReason ?? (entry.cancelled ? 'cancelled' : undefined)
    // Only recipe blocks are swept; a terminal adopted through a hook stays the user's.
    let leftovers: StoppedLeftoverProcess[] = []
    if (
      executionLabel.test(entry.label) &&
      entry.pid &&
      this.options.sweepLeftovers
    ) {
      leftovers = await this.options
        .sweepLeftovers(
          entry.pid,
          entry.startedAt === undefined
            ? null
            : Math.ceil((now - entry.startedAt) / 1000) + 1
        )
        .catch((error) => {
          this.options.log(`Rex leftover cleanup failed: ${String(error)}`)
          return []
        })
      if (leftovers.length)
        this.options.log(
          `stopped leftover processes for ${entry.executionId}: ${formatLeftoverProcessesList(leftovers)}`
        )
    }
    const failure =
      exit && !stopReason && !fileReport
        ? await this.readFailure(ref, entry, exit, now, read.state)
        : null
    const endDetail = failure?.detail.slice(0, 300)
    // No end reason fits, and Projects keeps a detail only behind a reason.
    const reportsUnknown = unknown
      ? endedWithReportsUnknown({
          code: exit?.exit_code ?? null,
          signal: exitSignal(exit),
        }).endDetail
      : null
    const exitReason =
      reportsUnknown ??
      failure?.reason ??
      (exit?.exit_code === 0 || !exit ? rexError(exit) : exitText(exit))
    await this.send(ref, entry, 'terminal', {
      provider: 'rex',
      runtimeStatus: failure?.startup
        ? 'startup_failed'
        : exit || stopReason || unknown || read.state === 'filed'
          ? 'exited'
          : 'lost',
      ...(failure?.startup && exit
        ? {
            exitCode: exit.exit_code,
            endReason: 'startup-failed',
            endDetail,
            endClass: 'crash',
          }
        : stopReason
          ? { exitedAt: Math.floor(now / 1000), terminationReason: stopReason }
          : exit
            ? {
                exitedAt: Math.floor(now / 1000),
                exitCode: exit.exit_code,
                ...(exitReason ? { terminationReason: exitReason } : {}),
                ...(exit.error?.startsWith('signal: ')
                  ? { signal: exit.error.slice(8) }
                  : {}),
              }
            : { terminationReason: reportsUnknown ?? restartDetail }),
      metadata: {
        rexRef: ref,
        rexAttempt: entry.attempt,
        ...(exit || stopReason ? { rexExitedAt: occurredAt } : {}),
        ...(entry.cancelReason !== undefined
          ? { cancelReason: entry.cancelReason }
          : {}),
        ...(leftovers.length ? { leftoverProcesses: leftovers } : {}),
      },
    })
    entry.terminal = true
    await this.save()
    const admission = this.admissions.get(ref)
    if (admission && this.options.admission)
      await this.options.admission
        .finish(
          admission.key,
          admission.leaseId,
          this.exitClass(exit, stopReason),
          exit ? exitText(exit) : detail
        )
        .catch(() => undefined)
    this.admissions.delete(ref)
    this.launches.delete(ref)
    await this.captureUsage(entry)
    if (stopReason || executionLabel.test(entry.label)) {
      const cleanup = this.options
        .onTerminal?.(entry.executionId, {
          exitCode: exit?.exit_code ?? null,
          signal: exitSignal(exit),
          terminationReason: stopReason ?? exitReason ?? restartDetail,
          ...(stopReason ? { stopReason } : {}),
          lost: !exit && !stopReason,
          outputTail: failure?.outputTail || (rexError(exit) ?? ''),
          durationMs:
            entry.startedAt === undefined
              ? 0
              : Math.max(0, now - entry.startedAt),
          report: fileReport ? 'filed' : read.state,
          startup: failure?.startup ?? false,
        })
        .catch((error) => {
          this.options.log(
            'Rex launch credential cleanup failed: ' + String(error)
          )
        })
      if (stopReason) await cleanup
    }
    // On observed exits, recipe blocks stay open until the exit is durably queued. A user
    // terminal adopted through a hook remains under the user's control.
    if (
      !stopReason &&
      executionLabel.test(entry.label) &&
      this.options.closeExited !== false
    ) {
      await this.options.client.close(ref).catch(() => {})
    }
  }

  private exitClass(
    exit: RexExit | undefined,
    stopReason: 'cancelled' | 'max-runtime' | undefined
  ): ExecutionExitClass {
    if (stopReason === 'cancelled') return 'cancelled'
    if (stopReason === 'max-runtime') return 'failed'
    if (!exit) return 'machine-lost'
    if (exit.error?.startsWith('signal: ')) return 'external-kill'
    return exit.exit_code === 0 ? 'completed' : 'failed'
  }

  private async adopt(
    block: RexBlock,
    observedExit?: RexExit,
    heartbeat = false
  ) {
    const ref = block.block_id
    const label = block.label ?? ''
    // A recipe block is known by its label and must be a Rex terminal block. A
    // block a hook registered (an orchestrator started by hand in any shell
    // block) is known by that registration, whatever created the block.
    const registered = this.registrations.get(ref)
    const id = executionLabel.test(label) ? baseExecutionId(label) : registered
    if (!id) return
    if (!registered && block.creator_name !== 'com.superlogical.terminal')
      return
    let entry = this.tracked.get(ref)
    if (entry?.terminal) return
    if (!entry && this.waitsForLaunchMetadata(id)) return
    // A block that an earlier daemon version tracked has no record yet.
    if (entry) {
      await this.applyLaunchRecord(entry)
      this.watch(ref, entry)
    }
    const process = await this.options.client.process(ref)
    const pid = process.child?.pid ?? null
    if (!entry) entry = await this.recordStarted(ref, id, label, pid)
    if (pid && entry.pid && pid !== entry.pid) {
      await this.terminal(ref, entry, undefined, 'Rex restored a fresh shell')
    } else if (observedExit || process.last_exit) {
      await this.terminal(ref, entry, observedExit ?? process.last_exit!)
    } else if (pid && !entry.pid) {
      entry.pid = pid
      await this.send(ref, entry, 'pid', { pid })
      await this.save()
    } else if (pid && heartbeat) {
      await this.send(ref, entry, 'heartbeat', { heartbeat: true }, true)
      this.scheduleUsageCapture(entry)
    }
  }

  private waitsForLaunchMetadata(executionId: string): boolean {
    const delegation = this.options.delegations?.get(executionId)
    return Boolean(delegation && !delegation.metadataRecorded)
  }

  private async lostAll() {
    for (const [ref, entry] of this.tracked) await this.terminal(ref, entry)
  }

  /** A successful complete list is evidence of missing blocks. Failed queries are not. */
  async reconcile(heartbeat = true, instance?: string) {
    await this.load()
    for (const [ref, id, session] of (await this.options.registrations?.()) ??
      []) {
      const blockRef = rexBlockRef(ref)
      if (!blockRef || !executionLabel.test(id)) continue
      this.setRegistration(blockRef, id, session)
      if (heartbeat) await this.followRegistration(blockRef)
    }
    const blocks = await this.options.client.list()
    const present = new Set(blocks.map((block) => block.block_id))
    const bootTime = await (this.options.bootTimeMs ?? hostBootTimeMs)()
    const serverRestarted =
      instance !== undefined &&
      this.instance !== undefined &&
      instance !== this.instance
    for (const [ref, entry] of this.tracked) {
      if (!present.has(ref)) {
        const hostRestarted =
          entry.startedAt !== undefined &&
          bootTime !== null &&
          entry.startedAt < bootTime
        // A lost runtime ends the Execution as interrupted in Projects.
        let detail = serverRestarted
          ? 'Rex server restarted'
          : 'Rex block disappeared'
        if (hostRestarted) detail = 'Host restarted'
        await this.terminal(ref, entry, undefined, detail)
        if (!entry.terminal) continue
        this.tracked.delete(ref)
        this.registrations.delete(ref)
        this.sessions.delete(ref)
      }
    }
    if (serverRestarted) await this.lostAll()
    if (instance !== undefined) {
      this.instance = instance
      await this.save()
    }
    for (const block of blocks) await this.adopt(block, undefined, heartbeat)
    const now = this.options.now?.() ?? Date.now()
    for (const [ref, entry] of this.tracked) {
      if (
        !entry.terminal &&
        !entry.ending &&
        entry.deadlineAt !== undefined &&
        entry.deadlineAt <= now
      )
        await this.stopWorker(ref, entry, 'max-runtime')
    }
    await this.save()
  }

  async event(event: RexEvent) {
    await this.load()
    const entry = this.tracked.get(event.ref)
    if (entry?.terminal) return
    switch (event.type) {
      case 'created':
      case 'changed':
        await this.adopt(await this.options.client.inspect(event.ref))
        break
      case 'exit':
        if (entry) await this.terminal(event.ref, entry, event.exit)
        else
          await this.adopt(
            await this.options.client.inspect(event.ref),
            event.exit
          )
        break
      case 'closed':
        if (entry)
          await this.terminal(event.ref, entry, undefined, 'Rex block closed')
        break
      case 'status':
        if (entry) {
          const status = event.status
          await this.send(
            event.ref,
            entry,
            'status',
            {
              metadata: {
                rexProgramStatus: {
                  state: sanitizeActivityText(status.state),
                  ...(status.kind
                    ? { kind: sanitizeActivityText(status.kind) }
                    : {}),
                  ...(status.progress !== undefined
                    ? { progress: status.progress }
                    : {}),
                  ...(status.id !== undefined
                    ? {
                        id:
                          status.id === ''
                            ? ''
                            : sanitizeActivityText(status.id),
                      }
                    : {}),
                  ...(status.app
                    ? { app: sanitizeActivityText(status.app) }
                    : {}),
                  occurredAt: new Date(
                    this.options.now?.() ?? Date.now()
                  ).toISOString(),
                },
              },
            },
            true
          )
        }
        break
      case 'output':
        if (entry) {
          const tap = this.taps.get(event.ref)
          if (tap) await tap.feedText(event.output)
        }
        break
    }
  }

  private health(version: RexVersion, healthy: boolean) {
    this.factsValue = {
      kind: 'rex',
      version: version.rex_version,
      apiRevision: version.api_revision,
      healthy,
    }
  }

  /**
   * A block may close before it is inspected, and the next list settles that.
   * Anything else, such as a full disk, is logged once a minute for each kind.
   */
  private async logEventFault(event: RexEvent, error: unknown) {
    const { cmd, code } = error as { cmd?: unknown; code?: unknown }
    const kind = `${event.type}:${code ?? (error instanceof Error ? error.name : '')}`
    const now = this.options.now?.() ?? Date.now()
    const last = this.eventFaults.get(kind)
    if (last !== undefined && now - last < 60_000) return
    // Only a call of Rex fails because its block is gone.
    if (typeof cmd === 'string') {
      const blocks = await this.options.client.list().catch(() => null)
      if (blocks && !blocks.some((block) => block.block_id === event.ref))
        return
    }
    this.eventFaults.set(kind, now)
    this.options.log(
      `Rex event ${event.type} of ${event.ref} failed: ${redactSecrets(String(error))}`
    )
  }

  private warn(message: string) {
    if (this.warned.has(message)) return
    this.warned.add(message)
    this.options.log(message)
  }

  start() {
    this.task ??= this.run()
    return this.task
  }

  async stop() {
    this.controller.abort()
    for (const timer of this.endTimers.values()) clearTimeout(timer)
    this.endTimers.clear()
    for (const timer of this.deadlineTimers.values()) clearTimeout(timer)
    this.deadlineTimers.clear()
    const renewals = [...this.renewals.values()]
    this.renewals.clear()
    await Promise.all(renewals.map((stopRenewal) => stopRenewal()))
    // A renewed expiry is saved behind the queue: it must reach the disk.
    await this.serial
    await this.task
  }

  private async run() {
    const signal = this.controller.signal
    let version: RexVersion | undefined
    while (!signal.aborted) {
      const connection = new AbortController()
      const abort = () => connection.abort()
      signal.addEventListener('abort', abort, { once: true })
      let timer: ReturnType<typeof setInterval> | undefined
      let reconcileError: unknown
      let reconciling = false
      try {
        await this.queue(() => this.load())
        version = await this.options.client.version()
        const server = await this.options.client.server()
        if (!supportedRex(version) || !supportedRex(server)) {
          const unsupported = supportedRex(version) ? server : version
          this.health(unsupported, false)
          this.warn(unsupportedRexMessage(unsupported))
          return
        }
        await this.queue(() => this.reconcile(false, server.instance_id))
        this.health(server, true)
        timer = setInterval(() => {
          if (reconciling) return
          reconciling = true
          void this.queue(() => this.reconcile())
            .catch((error) => {
              reconcileError = error
              connection.abort()
            })
            .finally(() => {
              reconciling = false
            })
        }, this.options.reconcileMs ?? 60_000)
        for await (const event of this.options.client.events(
          connection.signal
        )) {
          if (signal.aborted) break
          await this.queue(() => this.event(event)).catch((error) =>
            this.logEventFault(event, error)
          )
        }
        if (reconcileError) throw reconcileError
        // The client renews a long stream by plan; any other end is an error.
        continue
      } catch (error) {
        if (signal.aborted) break
        if (error instanceof RexServerRestarted)
          await this.queue(() => this.lostAll())
        if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !version)
          return
        if (version) this.health(version, false)
        this.warn('Rex unavailable; waiting to reconnect')
      } finally {
        clearInterval(timer)
        connection.abort()
        signal.removeEventListener('abort', abort)
      }
      await delay(this.options.retryMs ?? 5000, undefined, { signal }).catch(
        () => {}
      )
    }
  }
}
