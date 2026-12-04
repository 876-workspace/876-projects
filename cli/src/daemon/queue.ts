import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { cpus, freemem, hostname, totalmem } from 'node:os'

import type {
  HeavyCheckParams,
  HeavyCheckResult,
  HeavyClass,
  HeavyHolder,
  HeavyProvenance,
  HeavyRequest,
  HeavyStatus,
  HeavyVerifyResult,
} from '@876/projects/agent-daemon'

import { Costs, DEFAULT_COST_MB, repositoryKey } from './costs.js'
import {
  HEAVY_SAMPLE_MS,
  ProcScanner,
  processPrivateRssMb,
  processTreeRssMb,
  type ObservedBusyTree,
  parseSwapMb,
} from './proc-scan.js'
import { MEMORY_PRESSURE_LIMIT, memoryReserveMb } from './memory-limits.js'
import { isProcessAlive } from './watcher.js'

export const DEFAULT_MIN_MEMORY_MB = 1500
export const ADMISSION_RECHECK_MS = 15_000
export const COMPLETED_STATUS_TTL_MS = 60_000
export { HEAVY_SAMPLE_MS, MEMORY_PRESSURE_LIMIT, memoryReserveMb }

export async function availableMemoryMb(
  readMeminfo: () => Promise<string> = () => readFile('/proc/meminfo', 'utf8')
) {
  try {
    const kb = /^MemAvailable:\s+(\d+) kB/m.exec(await readMeminfo())?.[1]
    if (kb) return Math.floor(Number(kb) / 1024)
  } catch {
    /* Other platforms use Node's free memory. */
  }
  return Math.floor(freemem() / 1024 / 1024)
}

function memoryPressureReason(pressure: number): string {
  return `memory pressure ${pressure}% (launches pause at ${MEMORY_PRESSURE_LIMIT}% or higher)`
}

export type CapacityWarning = { code: string; message: string }

/** Fair share and the worker limit warn on an admitted launch; they never hold it. */
export function capacityWarnings(input: {
  workers: number | null
  maxWorkers: number | null
  orchestratorQueued: number | null | undefined
  machineLabel?: string | null
}): CapacityWarning[] {
  const on = input.machineLabel ? input.machineLabel : 'this machine'
  const warnings: CapacityWarning[] = []
  const queued = input.orchestratorQueued ?? 0
  if (queued > 0)
    warnings.push({
      code: 'FAIR_SHARE',
      message: `This orchestrator already has ${queued} queued request${queued === 1 ? '' : 's'} on ${on}; launching anyway.`,
    })
  if (
    input.maxWorkers !== null &&
    input.workers !== null &&
    input.workers >= input.maxWorkers
  )
    warnings.push({
      code: 'MACHINE_AT_CAPACITY',
      message: `${input.workers} workers running, ${on} allows ${input.maxWorkers}; launching anyway.`,
    })
  return warnings
}

export type Admission =
  | { admit: true }
  | {
      admit: false
      reason: string
      /** Only this job's class is full; jobs of other classes behind it may still run. */
      classLimited?: true
    }

/** Dependencies and memory admission shared with managed worker launches. The worker limit only warns. */
export function decideAdmission(input: {
  minMemoryMb: number
  availableMb: number
  after: readonly string[]
  isTerminal: (executionId: string) => boolean
  /** Memory already promised to workers that started moments ago. */
  reservedMb?: number
  /** Memory held by observed external AI/MCP processes started outside eight76. */
  observedMb?: number
  /** Memory pressure (PSI `some avg10`, percent); swapping machines report it before MemAvailable drops. */
  pressure?: number
}): Admission {
  const waiting = input.after.filter((id) => !input.isTerminal(id))
  if (waiting.length)
    return { admit: false, reason: `waiting for ${waiting.join(', ')}` }
  if (input.pressure !== undefined && input.pressure >= MEMORY_PRESSURE_LIMIT)
    return {
      admit: false,
      reason: memoryPressureReason(input.pressure),
    }
  const observedMb = Math.max(0, input.observedMb ?? 0)
  const availableMb = Math.max(
    0,
    input.availableMb - (input.reservedMb ?? 0) - observedMb
  )
  if (availableMb < input.minMemoryMb)
    return {
      admit: false,
      reason:
        observedMb > 0
          ? `${Math.max(0, availableMb)} MB available (${observedMb} MB used by observed external processes), ${input.minMemoryMb} MB required`
          : `${Math.max(0, availableMb)} MB available, ${input.minMemoryMb} MB required`,
    }
  return { admit: true }
}

/** Workers one machine runs at once unless machine.json sets `maxWorkers`: half the cores, 2 GB of RAM each. */
export function defaultWorkerCap(totalMb: number, cores: number): number {
  return Math.max(
    1,
    Math.min(
      Math.floor(cores / 2),
      Math.floor((totalMb - memoryReserveMb(totalMb)) / 2048)
    )
  )
}

/**
 * The most memory one worker and everything it starts may use unless
 * machine.json sets `workerMemoryMaxMb`: all but the machine's reserve and
 * room for one more 2 GB worker, never under 2 GB. A runaway build then hits
 * its own worker's cap instead of starving every other worker.
 */
export function defaultWorkerMemoryMaxMb(totalMb: number): number {
  return Math.max(2048, Math.floor(totalMb - memoryReserveMb(totalMb) - 2048))
}

/** A worker that started this recently may not have used its memory yet. */
export const NEW_WORKER_RESERVE_MS = 60_000

export type Capacity = {
  availableMb: number
  totalMb: number
  cores: number
  pressure: number
  /** SwapTotal and SwapFree in MB; absent where the platform does not report them. */
  swapTotalMb?: number
  swapFreeMb?: number
}

/** PSI `some avg10` for memory, in percent; 0 where the kernel has no PSI. */
export async function memoryPressure(
  read: () => Promise<string> = () => readFile('/proc/pressure/memory', 'utf8')
): Promise<number> {
  try {
    return Number(/^some avg10=([\d.]+)/m.exec(await read())?.[1] ?? 0) || 0
  } catch {
    return 0 /* PSI is Linux-only. */
  }
}

export async function readCapacity(): Promise<Capacity> {
  const meminfo = await readFile('/proc/meminfo', 'utf8').catch(() => '')
  return {
    availableMb: await availableMemoryMb(async () => meminfo),
    totalMb: totalmem() / 1024 / 1024,
    cores: cpus().length,
    pressure: await memoryPressure(),
    ...parseSwapMb(meminfo),
  }
}

/**
 * MemAvailable a machine needs before it runs a heavy job while no other heavy
 * job runs, unless machine.json sets `heavyIdleFloorMb`. Idle agents can hold
 * memory just under the normal reserve-plus-cost requirement for hours; without
 * this floor the queue would never start anything.
 */
export const DEFAULT_HEAVY_IDLE_FLOOR_MB = 700

/** Swap counts as exhausted when less than this share of it is free. */
export const SWAP_EXHAUSTED_FREE_RATIO = 0.1

/** A machine without swap is never swap-exhausted; the memory floor protects it. */
export function swapExhausted(capacity: Capacity): boolean {
  if (!capacity.swapTotalMb || capacity.swapFreeMb === undefined) return false
  return capacity.swapFreeMb < capacity.swapTotalMb * SWAP_EXHAUSTED_FREE_RATIO
}

/**
 * Admission for the oldest queued heavy job when no heavy job runs: the
 * machine reserve and swap are relaxed so idle agents do not deadlock the
 * queue, but pressure, the idle floor, and the job's declared or class-default
 * memory requirement still gate admission.
 */
export function decideIdleHeavyAdmission(
  capacity: Capacity,
  floorMb: number,
  costMb: number
): Admission {
  // Pressure is a ten-second average and falls once the machine settles, so it
  // cannot hold the queue forever the way a fixed memory requirement can.
  if (capacity.pressure >= MEMORY_PRESSURE_LIMIT)
    return {
      admit: false,
      reason: memoryPressureReason(capacity.pressure),
    }
  // Full swap alone must not hold the queue: idle agents fill it for hours
  // while nothing heavy runs. Still require both the idle floor and the job's
  // own declared or class-default memory to be available so the OS does not
  // OOM-kill a job larger than MemAvailable.
  const availableMb = Math.floor(capacity.availableMb)
  const requiredCostMb = Math.ceil(Math.max(0, costMb))
  const requiredMb = Math.max(floorMb, requiredCostMb)
  if (availableMb < requiredMb)
    return {
      admit: false,
      reason:
        requiredCostMb > floorMb
          ? `${availableMb} MB available, ${requiredMb} MB required`
          : `no heavy job running, but ${availableMb} MB available is under this machine's ${floorMb} MB floor`,
    }
  return { admit: true }
}

/** Classes that change shared state: one of each at a time on a machine. */
export const EXCLUSIVE_HEAVY_CLASSES: ReadonlySet<HeavyClass> = new Set([
  'deploy',
  'migrate',
])

/**
 * Heavy jobs one machine runs at once: half its cores, and no more than its
 * memory (less the reserve) holds at the measured cost of this repository's
 * job. A machine always allows one.
 */
export function heavyConcurrencyLimit(
  capacity: Pick<Capacity, 'cores' | 'totalMb'>,
  costMb: number
): number {
  const byCores = Math.floor(capacity.cores / 2)
  const byMemory = Math.floor(
    (capacity.totalMb - memoryReserveMb(capacity.totalMb)) / Math.max(1, costMb)
  )
  return Math.max(1, Math.min(byCores, byMemory))
}

export function decideHeavyAdmission(
  capacity: Capacity,
  costMb: number,
  running: number,
  reservedMb = 0,
  lease?: { jobClass: HeavyClass; runningOfClass: number }
): Admission {
  if (capacity.pressure >= MEMORY_PRESSURE_LIMIT)
    return {
      admit: false,
      reason: memoryPressureReason(capacity.pressure),
    }
  if (
    lease &&
    EXCLUSIVE_HEAVY_CLASSES.has(lease.jobClass) &&
    lease.runningOfClass >= 1
  )
    return {
      admit: false,
      reason: `a ${lease.jobClass} job is already running on this machine (limit 1)`,
      classLimited: true,
    }
  const cap = heavyConcurrencyLimit(capacity, costMb)
  if (running >= cap)
    return {
      admit: false,
      reason: `${running} heavy jobs running (limit ${cap})`,
    }
  const availableMb = Math.floor(
    capacity.availableMb - memoryReserveMb(capacity.totalMb) - reservedMb
  )
  return decideAdmission({
    minMemoryMb: costMb,
    availableMb,
    after: [],
    isTerminal: () => true,
  })
}

export function heavyPriority(job: HeavyRequest) {
  if (job.jobClass === 'deploy' || job.jobClass === 'migrate') return 0
  if (job.role === 'orchestrator') return 1
  return job.executionId ? 2 : 3
}

/** `install` sorts after other ordinary classes within the same priority rank. */
export function heavyClassRank(jobClass: HeavyClass): number {
  return jobClass === 'install' ? 1 : 0
}

export function computeRetryAfterSec(
  p90DurationMs: number,
  elapsedMs: number
): number {
  const remainingSec = Math.ceil((p90DurationMs - elapsedMs) / 1000)
  return Math.max(60, Number.isFinite(remainingSec) ? remainingSec : 60)
}

export type HeavySignatureMatch = {
  jobClass: HeavyClass
  key: string
}

export type MachineHeavyEntry = {
  key: string
  class: HeavyClass | 'observed'
  provenance: HeavyProvenance
  who: string
  startedAt: number
  rssMb: number
  peakMb: number
  pidStart: string
}

export type MachineHeavyWaiter = {
  key: string
  class: HeavyClass
  position: number
  who: string
  waitedMs?: number
  behindKey?: string
}

export type MachineHeavySnapshot = {
  entries: MachineHeavyEntry[]
  waiters: MachineHeavyWaiter[]
  learnedLimits?: string[]
  memAvailableMb?: number
  availableMemoryBytes?: number
  memoryPressure?: number | null
}

type Job = {
  request: HeavyRequest
  status: HeavyStatus
  deadline: number
  enqueuedAt: number
  waitAccountedAt: number
  startedAt?: number
  costMb: number
  /** Where this job's measured peak is recorded: its key within its repository. */
  costKey: string
  pid?: number
  startTime?: string
  peakMb: number
  rssMb: number
  who: string
  lastActivity?: string
  lastActivityKey?: string
  lastActivityRssMb?: number
  holderPidStart?: string
  countedExit75?: boolean
  verificationId?: string
  dedupKey?: string
}

type SharedWaiter = {
  id: string
  request: HeavyRequest
  leaderId: string
  dedupKey: string
  deadline: number
  enqueuedAt: number
}

type CompletedStatusEntry = {
  status: HeavyStatus
  expiresAt: number
}

/** A passed verification stays reusable this long for the same commit, tree, command and toolchain. */
export const VERIFICATION_REUSE_TTL_MS = 30 * 60_000
const VERIFICATION_REUSE_LIMIT = 200

type ReusableVerification = {
  verifyResult: HeavyVerifyResult
  verificationId: string | null
  expiresAt: number
}

function verificationDedupKey(request: HeavyRequest): string | undefined {
  if (!request.fingerprint || !request.command) return undefined
  return JSON.stringify([request.fingerprint, request.command])
}

function jobAsHolder(job: Job): HeavyHolder {
  return {
    pid: job.pid ?? job.request.ownerPid,
    startTime: job.startTime ?? job.request.ownerStartTime,
    key: job.request.key,
    jobClass: job.request.jobClass,
    provenance: (job.request.provenance ?? 'queued') as HeavyProvenance,
    command: job.request.command ?? job.request.key,
    rssMb: job.rssMb > 0 ? job.rssMb : job.costMb,
    peakMb: job.peakMb > 0 ? job.peakMb : job.costMb,
    startedAt: job.startedAt ?? job.enqueuedAt,
    who: job.who,
  }
}

type TrackedObserved = ObservedBusyTree & {
  jobClass?: HeavyClass
  peakMb: number
  candidateSignature: boolean
}

function formatOrdinal(position: number): string {
  const suffix =
    position % 100 >= 11 && position % 100 <= 13
      ? 'th'
      : (['th', 'st', 'nd', 'rd'][position % 10] ?? 'th')
  return `${position}${suffix}`
}

function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

function defaultJobWho(request: HeavyRequest): string {
  if (request.who) return request.who
  if (request.role && request.executionId)
    return `${request.role} (${request.executionId})`
  if (request.executionId) return request.executionId
  return request.role ?? 'unattributed'
}

/** One host-local queue; slots reserve memory until the child's RSS catches up. */
export class HeavyQueue {
  private jobs = new Map<string, Job>()
  private waiters = new Map<string, SharedWaiter>()
  private activeByKey = new Map<string, string>()
  private completedStatuses = new Map<string, CompletedStatusEntry>()
  /** Passed verifications by dedup key (fingerprint and command). */
  private reusable = new Map<string, ReusableVerification>()
  private settledWaitersByLeader = new Map<string, Set<string>>()
  private observedHolders = new Map<string, TrackedObserved>()
  private timer?: ReturnType<typeof setInterval>
  private ticking: Promise<void> | null = null
  private stopped = false
  private lastSampleAt = -Infinity
  private lastCapacity: Capacity | null = null
  /** Private memory of the processes waiting in this queue, from the last tick. */
  private waitingMb = 0
  private psiSamplesSinceFlush = 0
  private readonly activities = new Set<Promise<void>>()
  private readonly scanner: ProcScanner | null

  constructor(
    private readonly options: {
      costs: Costs
      machine?: () => string
      capacity?: () => Promise<Capacity>
      alive?: typeof isProcessAlive
      sample?: typeof processTreeRssMb
      /** Private memory of one waiting client process. */
      sampleWaiter?: typeof processPrivateRssMb
      scanner?: ProcScanner
      matchSignature?: (argv: readonly string[]) => HeavySignatureMatch | null
      activity?: (
        executionId: string,
        text: string,
        running: boolean
      ) => Promise<void>
      warn?: (message: string) => void
      now?: () => number
      completedTtlMs?: number
      /** MemAvailable (MB) that admits the oldest job while no heavy job runs; machine.json `heavyIdleFloorMb`. */
      idleFloorMb?: () => Promise<number | undefined> | number | undefined
    }
  ) {
    this.scanner =
      options.scanner ??
      (!options.capacity && !options.sample
        ? new ProcScanner({ now: options.now })
        : null)
  }

  start() {
    this.timer = setInterval(() => {
      void this.tick().catch((error) =>
        this.options.warn?.(`Heavy queue: ${String(error)}`)
      )
    }, HEAVY_SAMPLE_MS)
  }

  async stop() {
    this.stopped = true
    clearInterval(this.timer)
    await this.ticking
    await Promise.all(this.activities)
    await this.flushCosts()
    this.jobs.clear()
    this.waiters.clear()
    this.activeByKey.clear()
    this.completedStatuses.clear()
    this.settledWaitersByLeader.clear()
    this.observedHolders.clear()
    this.reusable.clear()
  }

  async enqueue(request: HeavyRequest): Promise<HeavyStatus> {
    const id = randomUUID()
    const dedupKey = verificationDedupKey(request)
    const reused = dedupKey ? this.reusableResult(dedupKey) : undefined
    if (reused) {
      this.recordCompletedStatus(
        id,
        {
          id,
          state: 'completed',
          shared: true,
          reason: 'reused',
          machine: this.machineName(),
          ...(reused.verificationId
            ? { verificationId: reused.verificationId }
            : {}),
          verifyResult: reused.verifyResult,
        },
        this.options.now?.() ?? Date.now()
      )
      return this.status(id)
    }
    if (dedupKey && this.activeByKey.has(dedupKey)) {
      await this.tick()
      const leaderId = this.activeByKey.get(dedupKey)
      const leader = leaderId ? this.jobs.get(leaderId) : undefined
      if (
        leader &&
        (leader.status.state === 'queued' || leader.status.state === 'admitted')
      ) {
        const now = this.options.now?.() ?? Date.now()
        this.waiters.set(id, {
          id,
          request,
          leaderId: leader.status.id,
          dedupKey,
          deadline: now + request.maxWaitMs,
          enqueuedAt: now,
        })
        return this.status(id)
      }
    }

    const now = this.options.now?.() ?? Date.now()
    const machine = this.machineName()
    this.jobs.set(id, {
      request,
      status: {
        id,
        state: 'queued',
        reason: 'waiting for capacity',
        position: 1,
        machine,
      },
      deadline: now + request.maxWaitMs,
      enqueuedAt: now,
      waitAccountedAt: now,
      costMb:
        request.memoryMb ??
        this.options.costs.cost(
          request.key,
          request.jobClass,
          request.repository
        ),
      costKey: repositoryKey(request.repository, request.key),
      peakMb: 0,
      rssMb: 0,
      who: defaultJobWho(request),
      dedupKey,
    })
    if (dedupKey) this.activeByKey.set(dedupKey, id)
    await this.tick()
    return this.status(id)
  }

  status(id: string): HeavyStatus {
    const job = this.jobs.get(id)
    if (job) {
      return job.verificationId
        ? { ...job.status, verificationId: job.verificationId }
        : job.status
    }

    const waiter = this.waiters.get(id)
    if (waiter) {
      const leader = this.jobs.get(waiter.leaderId)
      if (
        leader &&
        (leader.status.state === 'queued' || leader.status.state === 'admitted')
      ) {
        const holder =
          leader.status.state === 'admitted'
            ? jobAsHolder(leader)
            : (leader.status.holder ?? jobAsHolder(leader))
        return {
          id: waiter.id,
          state: 'queued',
          shared: true,
          reason:
            leader.status.state === 'admitted'
              ? `sharing active verification (${leader.request.key})`
              : `sharing queued verification (${leader.request.key})`,
          position: leader.status.position ?? 1,
          machine: this.machineName(),
          holder,
          ...(leader.status.retryAfterSec !== undefined
            ? { retryAfterSec: leader.status.retryAfterSec }
            : {}),
          ...(leader.verificationId
            ? { verificationId: leader.verificationId }
            : {}),
        }
      }
      return {
        id: waiter.id,
        state: 'failed',
        shared: true,
        reason: 'shared verification holder is no longer registered',
      }
    }

    const completed = this.completedStatuses.get(id)
    if (completed) {
      const now = this.options.now?.() ?? Date.now()
      if (now < completed.expiresAt) return completed.status
      this.completedStatuses.delete(id)
    }

    return {
      id,
      state: 'failed',
      reason: 'heavy job is no longer registered',
    }
  }

  async started(
    id: string,
    pid: number,
    startTime: string,
    verificationId?: string
  ) {
    const job = this.jobs.get(id)
    if (!job || job.status.state !== 'admitted') return false
    Object.assign(job, {
      pid,
      startTime,
      ...(verificationId !== undefined ? { verificationId } : {}),
    })
    return true
  }

  async finish(id: string, expired = false, verifyResult?: HeavyVerifyResult) {
    if (this.waiters.has(id)) {
      this.waiters.delete(id)
      await this.tick()
      return
    }

    const job = this.jobs.get(id)
    if (!job) return
    const now = this.options.now?.() ?? Date.now()
    if (job.status.state === 'queued')
      this.options.costs.addWaitMs(now - job.waitAccountedAt)
    const isExpired = expired || job.status.state === 'expired'
    if (isExpired && !job.countedExit75) {
      job.countedExit75 = true
      this.options.costs.addExit75(1)
      if (job.request.executionId) {
        const text = `deferred ${job.request.key}: host busy`
        if (text !== job.lastActivity) {
          job.lastActivity = text
          this.sendActivity(job.request.executionId, text, false)
        }
      }
    }

    this.releaseActiveKey(job)
    if (job.dedupKey && verifyResult?.exitCode === 0 && !isExpired)
      this.rememberPassed(job.dedupKey, verifyResult, now)
    const terminalState: 'completed' | 'expired' | 'failed' = isExpired
      ? 'expired'
      : verifyResult || job.status.state === 'admitted'
        ? 'completed'
        : 'failed'
    const hadWaiters = this.settleWaitersForLeader(job, {
      state: terminalState,
      reason: isExpired
        ? (job.status.reason ?? 'maximum wait exceeded')
        : terminalState === 'failed'
          ? 'shared verification aborted before running'
          : undefined,
      verifyResult,
      now,
      holder: job.status.holder,
      retryAfterSec: job.status.retryAfterSec,
    })
    const verificationId = verifyResult?.verificationId ?? job.verificationId
    if (job.dedupKey || verifyResult || verificationId || hadWaiters) {
      this.recordCompletedStatus(
        id,
        {
          id,
          state: terminalState,
          machine: this.machineName(),
          ...(isExpired && job.status.reason
            ? { reason: job.status.reason }
            : {}),
          ...(isExpired && job.status.holder
            ? { holder: job.status.holder }
            : {}),
          ...(isExpired && job.status.retryAfterSec !== undefined
            ? { retryAfterSec: job.status.retryAfterSec }
            : {}),
          ...(verificationId ? { verificationId } : {}),
          ...(verifyResult ? { verifyResult } : {}),
        },
        now
      )
    }

    this.jobs.delete(id)
    if (job.peakMb > 0) {
      const capacity =
        this.lastCapacity ?? (await (this.options.capacity ?? readCapacity)())
      const durationMs =
        job.startedAt !== undefined
          ? Math.max(0, now - job.startedAt)
          : undefined
      await this.options.costs.record(
        job.costKey,
        job.peakMb,
        capacity.totalMb,
        durationMs
      )
    } else if (isExpired || job.status.state === 'queued') {
      await this.flushCosts()
    }
    await this.tick()
  }

  async check(params: HeavyCheckParams = {}): Promise<HeavyCheckResult> {
    await this.tick()
    const now = this.options.now?.() ?? Date.now()
    const machine = this.machineName()
    const capacity =
      this.lastCapacity ?? (await (this.options.capacity ?? readCapacity)())
    const reserveMb = memoryReserveMb(capacity.totalMb)

    const active = [...this.jobs.values()].filter(
      (job) => job.status.state === 'admitted'
    )
    const pending = this.sortedPending()
    const observed = [...this.observedHolders.values()]

    const admitted = active.map((job) => ({
      id: job.status.id,
      key: job.request.key,
      jobClass: job.request.jobClass,
      provenance: (job.request.provenance ?? 'queued') as 'queued' | 'guarded',
      costMb: job.costMb,
      pid: job.pid ?? job.request.ownerPid,
      startTime: job.startTime ?? job.request.ownerStartTime,
      command: job.request.command ?? job.request.key,
      rssMb: job.rssMb,
      peakMb: job.peakMb,
      startedAt: job.startedAt ?? job.enqueuedAt,
      who: job.who,
      ...(job.request.executionId
        ? { executionId: job.request.executionId }
        : {}),
    }))

    const queued = pending.map((job) => ({
      id: job.status.id,
      key: job.request.key,
      jobClass: job.request.jobClass,
      provenance: (job.request.provenance ?? 'queued') as 'queued' | 'guarded',
      position: job.status.position ?? 1,
      costMb: job.costMb,
      who: job.who,
      ...(job.request.executionId
        ? { executionId: job.request.executionId }
        : {}),
      waitedMs: Math.max(0, now - job.enqueuedAt),
      ...(job.status.holder?.key ? { behindKey: job.status.holder.key } : {}),
      ...(job.status.reason ? { reason: job.status.reason } : {}),
    }))

    const observedList = observed.map((tree) => ({
      pid: tree.pid,
      startTime: tree.startTime,
      key: tree.key,
      command: tree.command,
      argv: tree.argv,
      rssMb: tree.rssMb,
      cpuCores: tree.cpuCores,
      startedAt: tree.startedAt,
      who: tree.who,
      ...(tree.jobClass ? { jobClass: tree.jobClass } : {}),
    }))

    const holders = this.buildHolders(active, observed)
    const admissionCapacity = this.withoutWaiting(capacity)
    const checkCostMb =
      params.costMb ??
      (params.jobClass
        ? this.options.costs.cost(
            params.key ?? '',
            params.jobClass,
            params.repository
          )
        : DEFAULT_COST_MB.install)
    const concurrencyCap = heavyConcurrencyLimit(capacity, checkCostMb)
    const reserved = active.reduce(
      (sum, job) => sum + Math.max(0, job.costMb - job.rssMb),
      0
    )
    const checkLease = params.jobClass
      ? {
          jobClass: params.jobClass,
          runningOfClass: active.filter(
            (job) => job.request.jobClass === params.jobClass
          ).length,
        }
      : undefined
    const decision =
      pending.length > 0
        ? decideHeavyAdmission(
            admissionCapacity,
            checkCostMb,
            active.length + observed.length,
            reserved,
            checkLease
          )
        : await this.admission(
            admissionCapacity,
            checkCostMb,
            active.length + observed.length,
            reserved,
            checkLease
          )
    const busy = !decision.admit || queued.length > 0
    const busyReason = !decision.admit
      ? decision.reason
      : queued.length > 0
        ? `${queued.length} heavy job(s) queued`
        : undefined
    const primaryHolder = holders[0]
    const retryAfterSec = busy
      ? primaryHolder
        ? computeRetryAfterSec(
            this.options.costs.durationMs(primaryHolder.key),
            now - primaryHolder.startedAt
          )
        : 60
      : undefined

    return {
      machine,
      busy,
      ...(busyReason ? { busyReason } : {}),
      concurrencyCap,
      memAvailableMb: capacity.availableMb,
      totalMemoryMb: capacity.totalMb,
      reserveMb,
      memoryPressure: capacity.pressure,
      admitted,
      queued,
      observed: observedList,
      holders,
      ...(retryAfterSec !== undefined ? { retryAfterSec } : {}),
    }
  }

  liveSnapshot(): MachineHeavySnapshot {
    const now = this.options.now?.() ?? Date.now()
    const entries: MachineHeavyEntry[] = []
    for (const job of this.jobs.values()) {
      if (job.status.state !== 'admitted') continue
      const pid = job.pid ?? job.request.ownerPid
      const startTime = job.startTime ?? job.request.ownerStartTime
      entries.push({
        key: job.request.key,
        class: job.request.jobClass,
        provenance: job.request.provenance ?? 'queued',
        who: job.who,
        startedAt: Math.floor((job.startedAt ?? job.enqueuedAt) / 1000),
        rssMb: job.rssMb,
        peakMb: job.peakMb,
        pidStart: `${pid}:${startTime}`,
      })
    }
    for (const tree of this.observedHolders.values()) {
      entries.push({
        key: tree.key,
        class: tree.jobClass ?? 'observed',
        provenance: 'observed',
        who: tree.who,
        startedAt: Math.floor(tree.startedAt / 1000),
        rssMb: tree.rssMb,
        peakMb: tree.peakMb,
        pidStart: `${tree.pid}:${tree.startTime}`,
      })
    }
    const waiters: MachineHeavyWaiter[] = this.sortedPending().map((job) => ({
      key: job.request.key,
      class: job.request.jobClass,
      position: job.status.position ?? 1,
      who: job.who,
      waitedMs: Math.max(0, now - job.enqueuedAt),
      ...(job.status.holder?.key ? { behindKey: job.status.holder.key } : {}),
    }))
    const reserveMb = memoryReserveMb(
      this.lastCapacity?.totalMb ?? totalmem() / 1024 / 1024
    )
    const learnedLimits = this.options.costs
      .limits(reserveMb)
      .map((limit) => limit.reason.slice(0, 300))
      .sort()
      .slice(0, 200)
    return {
      entries,
      waiters,
      learnedLimits,
      ...(this.lastCapacity
        ? {
            memAvailableMb: this.lastCapacity.availableMb,
            availableMemoryBytes: this.lastCapacity.availableMb * 1024 * 1024,
            memoryPressure: this.lastCapacity.pressure,
          }
        : {}),
    }
  }

  snapshot() {
    return [...this.jobs.values()].map((job) => ({
      ...job.status,
      key: job.request.key,
      costMb: job.costMb,
    }))
  }

  tick(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (!this.ticking)
      this.ticking = this.update().finally(() => {
        this.ticking = null
      })
    return this.ticking
  }

  private machineName(): string {
    return this.options.machine?.() || hostname()
  }

  async idleFloorMb(): Promise<number> {
    try {
      return (await this.options.idleFloorMb?.()) ?? DEFAULT_HEAVY_IDLE_FLOOR_MB
    } catch (error) {
      this.options.warn?.(`Heavy idle floor: ${String(error)}`)
      return DEFAULT_HEAVY_IDLE_FLOOR_MB
    }
  }

  /**
   * The normal admission, except that with no heavy job running (queued or
   * observed) the head of the queue only needs the idle floor and spare swap.
   */
  private async admission(
    capacity: Capacity,
    costMb: number,
    running: number,
    reservedMb: number,
    lease?: { jobClass: HeavyClass; runningOfClass: number }
  ): Promise<Admission> {
    const decision = decideHeavyAdmission(
      capacity,
      costMb,
      running,
      reservedMb,
      lease
    )
    if (decision.admit || running > 0) return decision
    return decideIdleHeavyAdmission(capacity, await this.idleFloorMb(), costMb)
  }

  private sortedPending(): Job[] {
    return [...this.jobs.values()]
      .filter((job) => job.status.state === 'queued')
      .sort(
        (a, b) =>
          heavyPriority(a.request) - heavyPriority(b.request) ||
          heavyClassRank(a.request.jobClass) -
            heavyClassRank(b.request.jobClass)
      )
  }

  /**
   * What the queued clients themselves hold. Each only waits for admission, so
   * counting it as memory in use would let the queue block itself. Jobs the
   * daemon queues for itself name the daemon as owner and are not waiters.
   */
  private async queuedClientsMb(): Promise<number> {
    const owners = new Map<string, HeavyRequest>()
    for (const { request } of [
      ...this.sortedPending(),
      ...this.waiters.values(),
    ]) {
      if (request.ownerPid === process.pid) continue
      owners.set(`${request.ownerPid}:${request.ownerStartTime}`, request)
    }
    const sample = this.options.sampleWaiter ?? processPrivateRssMb
    const sizes = await Promise.all(
      [...owners.values()].map((request) =>
        sample(request.ownerPid, request.ownerStartTime).catch(() => 0)
      )
    )
    return sizes.reduce((sum, mb) => sum + Math.max(0, mb), 0)
  }

  /** Capacity as admission sees it: waiting clients' memory counts as available. */
  private withoutWaiting(capacity: Capacity): Capacity {
    return {
      ...capacity,
      availableMb: Math.min(
        capacity.totalMb,
        capacity.availableMb + this.waitingMb
      ),
    }
  }

  private buildHolders(
    active: readonly Job[],
    observed: readonly TrackedObserved[]
  ): HeavyHolder[] {
    return [
      ...active.map(jobAsHolder),
      ...observed.map((tree) => ({
        pid: tree.pid,
        startTime: tree.startTime,
        key: tree.key,
        ...(tree.jobClass ? { jobClass: tree.jobClass } : {}),
        provenance: 'observed' as const,
        command: tree.command,
        rssMb: tree.rssMb,
        peakMb: tree.peakMb,
        startedAt: tree.startedAt,
        who: tree.who,
      })),
    ]
  }

  private reusableResult(dedupKey: string): ReusableVerification | undefined {
    const found = this.reusable.get(dedupKey)
    if (!found) return undefined
    if ((this.options.now?.() ?? Date.now()) >= found.expiresAt) {
      this.reusable.delete(dedupKey)
      return undefined
    }
    return found
  }

  private rememberPassed(
    dedupKey: string,
    verifyResult: HeavyVerifyResult,
    now: number
  ) {
    this.reusable.delete(dedupKey)
    this.reusable.set(dedupKey, {
      verifyResult,
      verificationId: verifyResult.verificationId,
      expiresAt: now + VERIFICATION_REUSE_TTL_MS,
    })
    while (this.reusable.size > VERIFICATION_REUSE_LIMIT) {
      const oldest = this.reusable.keys().next().value
      if (oldest === undefined) break
      this.reusable.delete(oldest)
    }
  }

  private releaseActiveKey(job: Job) {
    if (job.dedupKey && this.activeByKey.get(job.dedupKey) === job.status.id) {
      this.activeByKey.delete(job.dedupKey)
    }
  }

  private recordCompletedStatus(id: string, status: HeavyStatus, now: number) {
    const ttlMs = this.options.completedTtlMs ?? COMPLETED_STATUS_TTL_MS
    this.completedStatuses.set(id, {
      status,
      expiresAt: now + ttlMs,
    })
  }

  private pruneCompletedStatuses(now: number) {
    for (const [id, entry] of this.completedStatuses) {
      if (now >= entry.expiresAt) {
        this.completedStatuses.delete(id)
        this.settledWaitersByLeader.delete(id)
      }
    }
    for (const [leaderId, waiterIds] of this.settledWaitersByLeader) {
      for (const waiterId of waiterIds) {
        if (!this.completedStatuses.has(waiterId)) {
          waiterIds.delete(waiterId)
        }
      }
      if (waiterIds.size === 0 && !this.jobs.has(leaderId)) {
        this.settledWaitersByLeader.delete(leaderId)
      }
    }
  }

  private settleWaitersForLeader(
    leader: Job,
    options: {
      state: 'completed' | 'expired' | 'failed'
      reason?: string
      verifyResult?: HeavyVerifyResult
      now: number
      holder?: HeavyHolder
      retryAfterSec?: number
    }
  ): boolean {
    const leaderId = leader.status.id
    const machine = this.machineName()
    const verificationId =
      options.verifyResult?.verificationId ?? leader.verificationId
    let settledIds = this.settledWaitersByLeader.get(leaderId)
    let hadWaiters = Boolean(settledIds && settledIds.size > 0)

    if (settledIds && (options.verifyResult || verificationId)) {
      for (const waiterId of settledIds) {
        const existing = this.completedStatuses.get(waiterId)
        if (!existing) continue
        this.recordCompletedStatus(
          waiterId,
          {
            ...existing.status,
            ...(verificationId ? { verificationId } : {}),
            ...(options.verifyResult
              ? { verifyResult: options.verifyResult }
              : {}),
          },
          options.now
        )
      }
    }

    for (const [waiterId, waiter] of this.waiters) {
      if (waiter.leaderId !== leaderId) continue
      hadWaiters = true
      this.waiters.delete(waiterId)
      if (!settledIds) {
        settledIds = new Set<string>()
        this.settledWaitersByLeader.set(leaderId, settledIds)
      }
      settledIds.add(waiterId)
      this.recordCompletedStatus(
        waiterId,
        {
          id: waiterId,
          state: options.state,
          shared: true,
          machine,
          ...(options.reason ? { reason: options.reason } : {}),
          ...(options.holder ? { holder: options.holder } : {}),
          ...(options.retryAfterSec !== undefined
            ? { retryAfterSec: options.retryAfterSec }
            : {}),
          ...(verificationId ? { verificationId } : {}),
          ...(options.verifyResult
            ? { verifyResult: options.verifyResult }
            : {}),
        },
        options.now
      )
    }

    return hadWaiters
  }

  private sendActivity(executionId: string, text: string, running: boolean) {
    const writing = Promise.resolve()
      .then(() => this.options.activity?.(executionId, text, running))
      .catch((error) => this.options.warn?.(`Heavy activity: ${String(error)}`))
      .finally(() => {
        this.activities.delete(writing)
      })
    this.activities.add(writing)
  }

  private async flushCosts() {
    await this.options.costs
      .flush()
      .catch((error) => this.options.warn?.(`Heavy costs: ${String(error)}`))
  }

  private async update() {
    const alive = this.options.alive ?? isProcessAlive
    const now = this.options.now?.() ?? Date.now()
    this.pruneCompletedStatuses(now)
    const sampling = now - this.lastSampleAt >= HEAVY_SAMPLE_MS
    if (sampling) this.lastSampleAt = now

    const ownedRoots: Array<{ pid: number; startTime: string }> = []
    for (const job of this.jobs.values()) {
      if (job.status.state !== 'admitted') continue
      ownedRoots.push({
        pid: job.request.ownerPid,
        startTime: job.request.ownerStartTime,
      })
      if (
        job.pid &&
        job.startTime &&
        (job.pid !== job.request.ownerPid ||
          job.startTime !== job.request.ownerStartTime)
      ) {
        ownedRoots.push({ pid: job.pid, startTime: job.startTime })
      }
    }

    const scan = this.scanner ? await this.scanner.scan({ ownedRoots }) : null
    const capacity: Capacity = this.options.capacity
      ? await this.options.capacity()
      : scan
        ? {
            availableMb: scan.memAvailableMb,
            totalMb: scan.totalMemoryMb,
            cores: scan.cores,
            pressure: scan.memoryPressure,
          }
        : await readCapacity()
    this.lastCapacity = capacity

    if (sampling) {
      this.options.costs.addPsiSample(capacity.pressure)
      this.psiSamplesSinceFlush++
      if (this.psiSamplesSinceFlush >= 30) {
        this.psiSamplesSinceFlush = 0
        await this.flushCosts()
      }
    }

    if (scan) {
      const nextObserved = new Map<string, TrackedObserved>()
      for (const tree of scan.busyTrees) {
        const id = `${tree.pid}:${tree.startTime}`
        const matched = this.options.matchSignature?.(tree.argv) ?? null
        const resolvedKey = matched ? matched.key : tree.key
        const candidateSignature = !matched
        const prev = this.observedHolders.get(id)
        const peakMb = Math.max(prev?.peakMb ?? 0, tree.rssMb)
        nextObserved.set(id, {
          ...tree,
          key: resolvedKey,
          ...(matched ? { jobClass: matched.jobClass } : {}),
          peakMb,
          candidateSignature,
        })
        if (!prev && candidateSignature) {
          await this.options.costs
            .recordCandidate(resolvedKey, capacity.totalMb)
            .catch((error) =>
              this.options.warn?.(`Heavy candidate: ${String(error)}`)
            )
        }
      }
      for (const [id, prev] of this.observedHolders) {
        if (nextObserved.has(id)) continue
        const durationMs = Math.max(0, now - prev.startedAt)
        if (prev.peakMb > 0) {
          await this.options.costs
            .record(prev.key, prev.peakMb, capacity.totalMb, durationMs, {
              candidateSignature: prev.candidateSignature,
            })
            .catch((error) =>
              this.options.warn?.(`Heavy observed record: ${String(error)}`)
            )
        }
      }
      this.observedHolders = nextObserved
    }

    for (const [id, job] of this.jobs) {
      if (!(await alive(job.request.ownerPid, job.request.ownerStartTime))) {
        if (job.status.state === 'queued')
          this.options.costs.addWaitMs(now - job.waitAccountedAt)
        this.releaseActiveKey(job)
        this.settleWaitersForLeader(job, {
          state: 'failed',
          reason: 'shared verification holder exited unexpectedly',
          now,
        })
        this.jobs.delete(id)
        const durationMs =
          job.startedAt !== undefined
            ? Math.max(0, now - job.startedAt)
            : undefined
        if (job.peakMb > 0)
          await this.options.costs.record(
            job.costKey,
            job.peakMb,
            capacity.totalMb,
            durationMs
          )
        continue
      }
      if (sampling && job.pid && job.startTime) {
        job.rssMb = this.options.sample
          ? await this.options.sample(job.pid, job.startTime).catch(() => 0)
          : scan
            ? scan.treeRssMb(job.pid, job.startTime)
            : await processTreeRssMb(job.pid, job.startTime).catch(() => 0)
        job.peakMb = Math.max(job.peakMb, job.rssMb)
      }
    }

    for (const [waiterId, waiter] of this.waiters) {
      if (
        !(await alive(waiter.request.ownerPid, waiter.request.ownerStartTime))
      ) {
        this.waiters.delete(waiterId)
        continue
      }
      if (now >= waiter.deadline) {
        this.waiters.delete(waiterId)
        const leader = this.jobs.get(waiter.leaderId)
        this.recordCompletedStatus(
          waiterId,
          {
            id: waiterId,
            state: 'expired',
            shared: true,
            reason: 'maximum wait exceeded',
            machine: this.machineName(),
            ...(leader ? { holder: jobAsHolder(leader) } : {}),
            ...(leader?.verificationId
              ? { verificationId: leader.verificationId }
              : {}),
          },
          now
        )
      }
    }

    const active = [...this.jobs.values()].filter(
      (job) => job.status.state === 'admitted'
    )
    const activeHolders = this.buildHolders(active, [
      ...this.observedHolders.values(),
    ])
    const activeHolderIds = new Set(
      activeHolders.map((h) => `${h.pid}:${h.startTime}`)
    )

    let reserved = active.reduce(
      (sum, job) => sum + Math.max(0, job.costMb - job.rssMb),
      0
    )
    let running = active.length + this.observedHolders.size
    const runningByClass = new Map<HeavyClass, number>()
    for (const job of active)
      runningByClass.set(
        job.request.jobClass,
        (runningByClass.get(job.request.jobClass) ?? 0) + 1
      )
    const pending = this.sortedPending()
    this.waitingMb = await this.queuedClientsMb()
    const admissionCapacity = this.withoutWaiting(capacity)
    const machine = this.machineName()
    let blockedBy: Job | undefined
    let queuedCount = 0
    let shouldFlushCosts = false

    for (let index = 0; index < pending.length; index++) {
      const job = pending[index]!
      const tickNow = this.options.now?.() ?? Date.now()
      this.options.costs.addWaitMs(tickNow - job.waitAccountedAt)
      job.waitAccountedAt = tickNow

      if (job.holderPidStart && !activeHolderIds.has(job.holderPidStart))
        job.holderPidStart = undefined

      // Only the head of the queue may use the idle rule; `running` is 0 only
      // before anything has been admitted this pass.
      const lease = {
        jobClass: job.request.jobClass,
        runningOfClass: runningByClass.get(job.request.jobClass) ?? 0,
      }
      const decision = blockedBy
        ? decideHeavyAdmission(
            admissionCapacity,
            job.costMb,
            running,
            reserved,
            lease
          )
        : await this.admission(
            admissionCapacity,
            job.costMb,
            running,
            reserved,
            lease
          )
      const fallbackBlockedHolder: HeavyHolder | undefined = blockedBy
        ? {
            pid: blockedBy.request.ownerPid,
            startTime: blockedBy.request.ownerStartTime,
            key: blockedBy.request.key,
            jobClass: blockedBy.request.jobClass,
            provenance: blockedBy.request.provenance ?? 'queued',
            command: blockedBy.request.command ?? blockedBy.request.key,
            rssMb: blockedBy.costMb,
            peakMb: blockedBy.costMb,
            startedAt: blockedBy.enqueuedAt,
            who: blockedBy.who,
          }
        : undefined
      const primaryHolder = activeHolders[0] ?? fallbackBlockedHolder
      const retryAfterSec = primaryHolder
        ? computeRetryAfterSec(
            this.options.costs.durationMs(primaryHolder.key),
            tickNow - primaryHolder.startedAt
          )
        : 60

      if (tickNow >= job.deadline) {
        const expireReason = decision.admit
          ? 'maximum wait exceeded'
          : decision.reason
        job.status = {
          id: job.status.id,
          state: 'expired',
          reason: expireReason,
          machine,
          ...(primaryHolder ? { holder: primaryHolder } : {}),
          retryAfterSec,
        }
        this.releaseActiveKey(job)
        this.settleWaitersForLeader(job, {
          state: 'expired',
          reason: expireReason,
          now: tickNow,
          holder: primaryHolder,
          retryAfterSec,
        })
        if (!job.countedExit75) {
          job.countedExit75 = true
          this.options.costs.addExit75(1)
          shouldFlushCosts = true
        }
      } else if (!blockedBy && decision.admit) {
        job.status = { id: job.status.id, state: 'admitted', machine }
        job.startedAt ??= tickNow
        job.holderPidStart = undefined
        reserved += job.costMb
        running++
        runningByClass.set(
          job.request.jobClass,
          (runningByClass.get(job.request.jobClass) ?? 0) + 1
        )
        const newHolder: HeavyHolder = {
          pid: job.pid ?? job.request.ownerPid,
          startTime: job.startTime ?? job.request.ownerStartTime,
          key: job.request.key,
          jobClass: job.request.jobClass,
          provenance: job.request.provenance ?? 'queued',
          command: job.request.command ?? job.request.key,
          rssMb: job.rssMb > 0 ? job.rssMb : job.costMb,
          peakMb: job.peakMb > 0 ? job.peakMb : job.costMb,
          startedAt: job.startedAt,
          who: job.who,
        }
        activeHolders.push(newHolder)
        activeHolderIds.add(`${newHolder.pid}:${newHolder.startTime}`)
      } else {
        const behindKey = blockedBy?.request.key ?? primaryHolder?.key
        const position = ++queuedCount
        job.holderPidStart = primaryHolder
          ? `${primaryHolder.pid}:${primaryHolder.startTime}`
          : undefined
        job.status = {
          id: job.status.id,
          state: 'queued',
          position,
          machine,
          ...(primaryHolder ? { holder: primaryHolder } : {}),
          retryAfterSec,
          reason: blockedBy
            ? `behind ${behindKey}`
            : `${decision.admit ? 'waiting for capacity' : decision.reason}${behindKey ? `, behind ${behindKey}` : ''}`,
        }
        // A job held only by its own class's limit does not hold up other classes.
        if (!(!decision.admit && decision.classLimited)) blockedBy ??= job
      }
    }

    if (shouldFlushCosts) await this.flushCosts()

    for (const job of this.jobs.values()) {
      if (!job.request.executionId) continue
      const executionId = job.request.executionId
      if (job.status.state === 'admitted') {
        const displayMb = job.rssMb > 0 ? job.rssMb : job.costMb
        const text = `running ${job.request.key} (${(displayMb / 1024).toFixed(1)} GB)`
        const sameRunningKey =
          job.lastActivityKey === `admitted:${job.request.key}`
        if (
          sameRunningKey &&
          Math.abs((job.lastActivityRssMb ?? 0) - displayMb) < 256
        )
          continue
        job.lastActivity = text
        job.lastActivityKey = `admitted:${job.request.key}`
        job.lastActivityRssMb = displayMb
        this.sendActivity(executionId, text, true)
      } else if (job.status.state === 'queued') {
        if (now - job.enqueuedAt < HEAVY_SAMPLE_MS) continue
        const position = job.status.position ?? 1
        const ordinal = formatOrdinal(position)
        const holder = job.status.holder
        const ageBucket = holder
          ? formatAge(now - holder.startedAt).replace(/^\d+s$/, '0s')
          : ''
        const activityKey = holder
          ? `queued:${position}:${holder.pid}:${holder.startTime}:${ageBucket.endsWith('s') ? 'sec' : ageBucket}`
          : `queued:${position}:${job.status.reason ?? 'waiting'}`
        if (activityKey === job.lastActivityKey) continue
        const text = holder
          ? `waiting for capacity on ${machine}: behind ${holder.key} (${holder.who}, ${(holder.rssMb / 1024).toFixed(1)} GB, ${formatAge(now - holder.startedAt)}), ${ordinal} in line`
          : `waiting for capacity on ${machine}: ${job.status.reason ?? 'waiting'}, ${ordinal} in line`
        job.lastActivity = text
        job.lastActivityKey = activityKey
        this.sendActivity(executionId, text, false)
      } else if (job.status.state === 'expired') {
        const text = `deferred ${job.request.key}: host busy`
        if (text === job.lastActivity) continue
        job.lastActivity = text
        job.lastActivityKey = 'expired'
        this.sendActivity(executionId, text, false)
      }
    }
  }
}
