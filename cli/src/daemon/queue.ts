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
} from '@876/projects/agent-daemon'

import { Costs, DEFAULT_COST_MB } from './costs.js'
import {
  HEAVY_SAMPLE_MS,
  ProcScanner,
  processTreeRssMb,
  type ObservedBusyTree,
} from './proc-scan.js'
import { isProcessAlive } from './watcher.js'

export const DEFAULT_MIN_MEMORY_MB = 1500
export const ADMISSION_RECHECK_MS = 15_000
export { HEAVY_SAMPLE_MS }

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

export type Admission = { admit: true } | { admit: false; reason: string }

/** Dependencies and memory admission shared with managed worker launches. */
export function decideAdmission(input: {
  minMemoryMb: number
  availableMb: number
  after: readonly string[]
  isTerminal: (executionId: string) => boolean
}): Admission {
  const waiting = input.after.filter((id) => !input.isTerminal(id))
  if (waiting.length)
    return { admit: false, reason: `waiting for ${waiting.join(', ')}` }
  if (input.availableMb < input.minMemoryMb)
    return {
      admit: false,
      reason: `${input.availableMb} MB available, ${input.minMemoryMb} MB required`,
    }
  return { admit: true }
}

export type Capacity = {
  availableMb: number
  totalMb: number
  cores: number
  pressure: number
}
export const memoryReserveMb = (totalMb: number) =>
  totalMb <= 4096 ? 768 : 1536

export async function readCapacity(): Promise<Capacity> {
  let pressure = 0
  try {
    const text = await readFile('/proc/pressure/memory', 'utf8')
    pressure = Number(/^some avg10=([\d.]+)/m.exec(text)?.[1] ?? 0)
  } catch {
    /* PSI is Linux-only. */
  }
  return {
    availableMb: await availableMemoryMb(),
    totalMb: totalmem() / 1024 / 1024,
    cores: cpus().length,
    pressure,
  }
}

export function decideHeavyAdmission(
  capacity: Capacity,
  costMb: number,
  running: number,
  reservedMb = 0
): Admission {
  if (capacity.pressure >= 20)
    return {
      admit: false,
      reason: `memory pressure ${capacity.pressure}% (limit <20%)`,
    }
  const cap = Math.max(1, Math.floor(capacity.cores / 2))
  if (running >= cap)
    return { admit: false, reason: `${running} heavy jobs running (limit ${cap})` }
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
  private observedHolders = new Map<string, TrackedObserved>()
  private timer?: ReturnType<typeof setInterval>
  private ticking: Promise<void> | null = null
  private stopped = false
  private lastSampleAt = -Infinity
  private lastCapacity: Capacity | null = null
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
      scanner?: ProcScanner
      matchSignature?: (
        argv: readonly string[]
      ) => HeavySignatureMatch | null
      activity?: (
        executionId: string,
        text: string,
        running: boolean
      ) => Promise<void>
      warn?: (message: string) => void
      now?: () => number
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
    this.observedHolders.clear()
  }

  async enqueue(request: HeavyRequest): Promise<HeavyStatus> {
    const id = randomUUID()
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
      costMb: this.options.costs.cost(request.key, request.jobClass),
      peakMb: 0,
      rssMb: 0,
      who: defaultJobWho(request),
    })
    await this.tick()
    return this.status(id)
  }

  status(id: string): HeavyStatus {
    return (
      this.jobs.get(id)?.status ?? {
        id,
        state: 'failed',
        reason: 'heavy job is no longer registered',
      }
    )
  }

  async started(id: string, pid: number, startTime: string) {
    const job = this.jobs.get(id)
    if (!job || job.status.state !== 'admitted') return false
    Object.assign(job, { pid, startTime })
    return true
  }

  async finish(id: string, expired = false) {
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
    this.jobs.delete(id)
    if (job.peakMb > 0) {
      const capacity =
        this.lastCapacity ?? (await (this.options.capacity ?? readCapacity)())
      const durationMs =
        job.startedAt !== undefined ? Math.max(0, now - job.startedAt) : undefined
      await this.options.costs.record(
        job.request.key,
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
    const concurrencyCap = Math.max(1, Math.floor(capacity.cores / 2))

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
      ...(job.status.holder?.key
        ? { behindKey: job.status.holder.key }
        : {}),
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
    const checkCostMb =
      params.costMb ??
      (params.jobClass
        ? this.options.costs.cost(params.key ?? '', params.jobClass)
        : DEFAULT_COST_MB.install)
    const reserved = active.reduce(
      (sum, job) => sum + Math.max(0, job.costMb - job.rssMb),
      0
    )
    const decision = decideHeavyAdmission(
      capacity,
      checkCostMb,
      active.length + observed.length,
      reserved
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
      ...(job.status.holder?.key
        ? { behindKey: job.status.holder.key }
        : {}),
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

  private buildHolders(
    active: readonly Job[],
    observed: readonly TrackedObserved[]
  ): HeavyHolder[] {
    return [
      ...active.map((job) => ({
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
      })),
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
        this.jobs.delete(id)
        const durationMs =
          job.startedAt !== undefined ? Math.max(0, now - job.startedAt) : undefined
        if (job.peakMb > 0)
          await this.options.costs.record(
            job.request.key,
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
    const pending = this.sortedPending()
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

      const decision = decideHeavyAdmission(
        capacity,
        job.costMb,
        running,
        reserved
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
        job.status = {
          id: job.status.id,
          state: 'expired',
          reason: decision.admit ? 'maximum wait exceeded' : decision.reason,
          machine,
          ...(primaryHolder ? { holder: primaryHolder } : {}),
          retryAfterSec,
        }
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
        blockedBy ??= job
      }
    }

    if (shouldFlushCosts) await this.flushCosts()

    for (const job of this.jobs.values()) {
      if (!job.request.executionId) continue
      const executionId = job.request.executionId
      if (job.status.state === 'admitted') {
        const displayMb = job.rssMb > 0 ? job.rssMb : job.costMb
        const text = `running ${job.request.key} (${(displayMb / 1024).toFixed(1)} GB)`
        const sameRunningKey = job.lastActivityKey === `admitted:${job.request.key}`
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
