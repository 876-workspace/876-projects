import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { cpus, freemem, totalmem } from 'node:os'

import type { HeavyRequest, HeavyStatus } from '@876/projects/agent-daemon'
import { isProcessAlive } from './watcher.js'
import { Costs, processTreeRssMb } from './costs.js'

export const DEFAULT_MIN_MEMORY_MB = 1500
export const ADMISSION_RECHECK_MS = 15_000
export const HEAVY_SAMPLE_MS = 2000

export async function availableMemoryMb(readMeminfo: () => Promise<string> = () => readFile('/proc/meminfo', 'utf8')) {
  try {
    const kb = /^MemAvailable:\s+(\d+) kB/m.exec(await readMeminfo())?.[1]
    if (kb) return Math.floor(Number(kb) / 1024)
  } catch { /* Other platforms use Node's free memory. */ }
  return Math.floor(freemem() / 1024 / 1024)
}

export type Admission = { admit: true } | { admit: false; reason: string }

/** Dependencies and memory admission shared with managed worker launches. */
export function decideAdmission(input: {
  minMemoryMb: number; availableMb: number; after: readonly string[]
  isTerminal: (executionId: string) => boolean
}): Admission {
  const waiting = input.after.filter((id) => !input.isTerminal(id))
  if (waiting.length) return { admit: false, reason: `waiting for ${waiting.join(', ')}` }
  if (input.availableMb < input.minMemoryMb)
    return { admit: false, reason: `${input.availableMb} MB available, ${input.minMemoryMb} MB required` }
  return { admit: true }
}

export type Capacity = { availableMb: number; totalMb: number; cores: number; pressure: number }
export const memoryReserveMb = (totalMb: number) => totalMb <= 4096 ? 768 : 1536

export async function readCapacity(): Promise<Capacity> {
  let pressure = 0
  try {
    const text = await readFile('/proc/pressure/memory', 'utf8')
    pressure = Number(/^some avg10=([\d.]+)/m.exec(text)?.[1] ?? 0)
  } catch { /* PSI is Linux-only. */ }
  return { availableMb: await availableMemoryMb(), totalMb: totalmem() / 1024 / 1024, cores: cpus().length, pressure }
}

export function decideHeavyAdmission(capacity: Capacity, costMb: number, running: number, reservedMb = 0): Admission {
  if (capacity.pressure >= 20) return { admit: false, reason: `memory pressure ${capacity.pressure}% (limit <20%)` }
  const cap = Math.max(1, Math.floor(capacity.cores / 2))
  if (running >= cap) return { admit: false, reason: `${running} heavy jobs running (limit ${cap})` }
  const availableMb = Math.floor(capacity.availableMb - memoryReserveMb(capacity.totalMb) - reservedMb)
  return decideAdmission({ minMemoryMb: costMb, availableMb, after: [], isTerminal: () => true })
}

export function heavyPriority(job: HeavyRequest) {
  if (job.jobClass === 'deploy' || job.jobClass === 'migrate') return 0
  if (job.role === 'orchestrator') return 1
  return job.executionId ? 2 : 3
}

type Job = {
  request: HeavyRequest; status: HeavyStatus; deadline: number; costMb: number
  pid?: number; startTime?: string; peakMb: number; rssMb: number
  lastActivity?: string
}

/** One host-local queue; slots reserve memory until the child's RSS catches up. */
export class HeavyQueue {
  private jobs = new Map<string, Job>()
  private timer?: ReturnType<typeof setInterval>
  private ticking: Promise<void> | null = null
  private stopped = false
  private lastSampleAt = -Infinity
  private readonly activities = new Set<Promise<void>>()

  constructor(private readonly options: {
    costs: Costs
    capacity?: () => Promise<Capacity>
    alive?: typeof isProcessAlive
    sample?: typeof processTreeRssMb
    activity?: (executionId: string, text: string, running: boolean) => Promise<void>
    warn?: (message: string) => void
    now?: () => number
  }) {}

  start() {
    this.timer = setInterval(() => { void this.tick().catch((error) => this.options.warn?.(`Heavy queue: ${String(error)}`)) }, HEAVY_SAMPLE_MS)
  }

  async stop() {
    this.stopped = true
    clearInterval(this.timer)
    await this.ticking
    await Promise.all(this.activities)
    this.jobs.clear()
  }

  async enqueue(request: HeavyRequest): Promise<HeavyStatus> {
    const id = randomUUID()
    this.jobs.set(id, { request, status: { id, state: 'queued', reason: 'waiting for capacity', position: 1 },
      deadline: (this.options.now?.() ?? Date.now()) + request.maxWaitMs,
      costMb: this.options.costs.cost(request.key, request.jobClass), peakMb: 0, rssMb: 0 })
    await this.tick()
    return this.status(id)
  }

  status(id: string): HeavyStatus {
    return this.jobs.get(id)?.status ?? { id, state: 'failed', reason: 'heavy job is no longer registered' }
  }

  async started(id: string, pid: number, startTime: string) {
    const job = this.jobs.get(id)
    if (!job || job.status.state !== 'admitted') return false
    Object.assign(job, { pid, startTime })
    return true
  }

  async finish(id: string) {
    const job = this.jobs.get(id)
    if (!job) return
    this.jobs.delete(id)
    if (job.peakMb > 0) {
      const capacity = await (this.options.capacity ?? readCapacity)()
      await this.options.costs.record(job.request.key, job.peakMb, capacity.totalMb)
    }
    await this.tick()
  }

  snapshot() { return [...this.jobs.values()].map((job) => ({ ...job.status, key: job.request.key, costMb: job.costMb })) }

  tick(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (!this.ticking) this.ticking = this.update().finally(() => { this.ticking = null })
    return this.ticking
  }

  private async update() {
    const capacity = await (this.options.capacity ?? readCapacity)()
    const alive = this.options.alive ?? isProcessAlive
    const now = this.options.now?.() ?? Date.now()
    const sampling = now - this.lastSampleAt >= HEAVY_SAMPLE_MS
    if (sampling) this.lastSampleAt = now
    for (const [id, job] of this.jobs) {
      if (!(await alive(job.request.ownerPid, job.request.ownerStartTime))) {
        this.jobs.delete(id)
        if (job.peakMb > 0) await this.options.costs.record(job.request.key, job.peakMb, capacity.totalMb)
        continue
      }
      if (sampling && job.pid && job.startTime) {
        job.rssMb = await (this.options.sample ?? processTreeRssMb)(job.pid, job.startTime).catch(() => 0)
        job.peakMb = Math.max(job.peakMb, job.rssMb)
      }
    }
    const active = [...this.jobs.values()].filter((job) => job.status.state === 'admitted')
    let reserved = active.reduce((sum, job) => sum + Math.max(0, job.costMb - job.rssMb), 0)
    let running = active.length
    const pending = [...this.jobs.values()].filter((job) => job.status.state === 'queued')
      .sort((a, b) => heavyPriority(a.request) - heavyPriority(b.request))
    let blockedBy: string | undefined
    for (let index = 0; index < pending.length; index++) {
      const job = pending[index]!
      const decision = decideHeavyAdmission(capacity, job.costMb, running, reserved)
      const now = this.options.now?.() ?? Date.now()
      if (now >= job.deadline) job.status = { id: job.status.id, state: 'expired', reason: decision.admit ? 'maximum wait exceeded' : decision.reason }
      else if (!blockedBy && decision.admit) {
        job.status = { id: job.status.id, state: 'admitted' }
        reserved += job.costMb
        running++
      } else {
        const behind = blockedBy ?? active[0]?.request.key
        job.status = { id: job.status.id, state: 'queued', position: active.length + index + 1,
          reason: blockedBy ? `behind ${behind}` : `${decision.admit ? 'waiting for capacity' : decision.reason}${behind ? `, behind ${behind}` : ''}` }
        blockedBy ??= job.request.key
      }
    }
    for (const job of this.jobs.values()) {
      if (!job.request.executionId || !['queued', 'admitted'].includes(job.status.state)) continue
      const running = job.status.state === 'admitted'
      const position = job.status.position ?? 1
      const suffix = position % 100 >= 11 && position % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][position % 10] ?? 'th')
      const text = running ? `running ${job.request.key}`
        : `waiting for capacity (${position}${suffix}, ${job.status.reason})`
      if (text === job.lastActivity) continue
      job.lastActivity = text
      const executionId = job.request.executionId
      const writing = Promise.resolve().then(() => this.options.activity?.(executionId, text, running))
        .catch((error) => this.options.warn?.(`Heavy activity: ${String(error)}`))
        .finally(() => { this.activities.delete(writing) })
      this.activities.add(writing)
    }
  }
}
