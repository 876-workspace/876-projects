import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { HeavyClass } from '@876/projects/agent-daemon'
import type { MachineHeavyStats } from '@876/projects'

export const DEFAULT_COST_MB: Record<HeavyClass, number> = {
  check: 2560,
  test: 1536,
  build: 3072,
  install: 1024,
  deploy: 3072,
  migrate: 1536,
}

const HISTORY_LIMIT = 50
const DAILY_RETENTION_DAYS = 90
const DAY_MS = 86_400_000

export type CostRecord = {
  peaksMb: number[]
  requiredMb: number
  machineMb: number
  durationsMs: number[]
  requiredDurationMs: number
  candidateSignature?: boolean
}

export type DailyCounter = {
  waitMs: number
  exit75Count: number
  psiHighSamples: number
  psiTotalSamples: number
}

export type DailyCostStats = DailyCounter & {
  date: string
  waitMinutes: number
  psiHighShare: number
}

export type KeyCostStats = CostRecord & {
  key: string
  candidateSignature: boolean
}

export type HeavyCostStats = {
  sinceDays: number
  keys: KeyCostStats[]
  candidateSignatures: KeyCostStats[]
  daily: DailyCostStats[]
  totals: DailyCounter & {
    waitMinutes: number
    psiHighShare: number
  }
}

type CostsFile = {
  keys: Record<string, CostRecord>
  daily: Record<string, DailyCounter>
}

function p90(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * 0.9) - 1]!
}

function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function emptyDaily(): DailyCounter {
  return { waitMs: 0, exit75Count: 0, psiHighSamples: 0, psiTotalSamples: 0 }
}

/** Retains bounded per-key peak/duration history and daily counters, never command arguments. */
/** The cost record key for a job in one repository. */
export function repositoryKey(repository: string | undefined, key: string) {
  return repository ? `${repository}::${key}` : key
}

export class Costs {
  private records: Record<string, CostRecord> = {}
  private daily: Record<string, DailyCounter> = {}
  private writing = Promise.resolve()

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now
  ) {}

  async load() {
    try {
      const parsed = JSON.parse(
        await readFile(this.file, 'utf8')
      ) as Partial<CostsFile>
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error('Invalid costs history format.')
      const rawKeys = parsed.keys ?? {}
      if (typeof rawKeys !== 'object' || Array.isArray(rawKeys))
        throw new Error('Invalid costs keys format.')
      for (const [key, record] of Object.entries(rawKeys)) {
        if (
          record &&
          Array.isArray(record.peaksMb) &&
          record.peaksMb.every((n) => Number.isFinite(n) && n > 0) &&
          Number.isFinite(record.requiredMb) &&
          record.requiredMb >= 0 &&
          Number.isFinite(record.machineMb) &&
          record.machineMb > 0
        ) {
          const durationsMs = Array.isArray(record.durationsMs)
            ? record.durationsMs
                .filter((n) => Number.isFinite(n) && n > 0)
                .slice(-HISTORY_LIMIT)
            : []
          const requiredDurationMs =
            Number.isFinite(record.requiredDurationMs) &&
            record.requiredDurationMs >= 0
              ? record.requiredDurationMs
              : p90(durationsMs)
          this.records[key] = {
            peaksMb: record.peaksMb.slice(-HISTORY_LIMIT),
            requiredMb: record.requiredMb,
            machineMb: record.machineMb,
            durationsMs,
            requiredDurationMs,
            ...(record.candidateSignature ? { candidateSignature: true } : {}),
          }
        }
      }
      const rawDaily = parsed.daily ?? {}
      if (typeof rawDaily !== 'object' || Array.isArray(rawDaily))
        throw new Error('Invalid costs daily format.')
      for (const [date, counter] of Object.entries(rawDaily)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !counter) continue
        if (
          Number.isFinite(counter.waitMs) &&
          counter.waitMs >= 0 &&
          Number.isFinite(counter.exit75Count) &&
          counter.exit75Count >= 0 &&
          Number.isFinite(counter.psiHighSamples) &&
          counter.psiHighSamples >= 0 &&
          Number.isFinite(counter.psiTotalSamples) &&
          counter.psiTotalSamples >= 0
        ) {
          this.daily[date] = {
            waitMs: counter.waitMs,
            exit75Count: counter.exit75Count,
            psiHighSamples: counter.psiHighSamples,
            psiTotalSamples: counter.psiTotalSamples,
          }
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  /**
   * What a job of this class needs. A repository's own measurements come
   * first: the same `check` costs far more in one repository than another.
   * Without them the key's measurements from any repository apply, then the
   * class default.
   */
  cost(key: string, jobClass: HeavyClass, repository?: string) {
    return (
      (repository && this.records[repositoryKey(repository, key)]?.requiredMb) ||
      this.records[key]?.requiredMb ||
      DEFAULT_COST_MB[jobClass]
    )
  }

  durationMs(key: string): number {
    return this.records[key]?.requiredDurationMs ?? 0
  }

  async record(
    key: string,
    peakMb: number,
    machineMb: number,
    durationMs?: number,
    options?: { candidateSignature?: boolean }
  ) {
    const validPeak = Number.isFinite(peakMb) && peakMb > 0
    const validDuration =
      durationMs !== undefined && Number.isFinite(durationMs) && durationMs > 0
    if (!validPeak && !validDuration) return

    const existing = this.records[key]
    const peaksMb = validPeak
      ? [...(existing?.peaksMb ?? []), Math.ceil(peakMb)].slice(-HISTORY_LIMIT)
      : [...(existing?.peaksMb ?? [])]
    const durationsMs = validDuration
      ? [...(existing?.durationsMs ?? []), Math.ceil(durationMs!)].slice(
          -HISTORY_LIMIT
        )
      : [...(existing?.durationsMs ?? [])]
    const candidateSignature =
      options?.candidateSignature !== undefined
        ? options.candidateSignature
        : existing?.candidateSignature

    this.records[key] = {
      peaksMb,
      requiredMb: p90(peaksMb),
      machineMb,
      durationsMs,
      requiredDurationMs: p90(durationsMs),
      ...(candidateSignature ? { candidateSignature: true } : {}),
    }
    await this.flush()
  }

  async recordCandidate(key: string, machineMb: number) {
    const existing = this.records[key]
    if (
      existing?.candidateSignature &&
      existing.machineMb === machineMb
    )
      return
    this.records[key] = {
      peaksMb: [...(existing?.peaksMb ?? [])],
      requiredMb: existing?.requiredMb ?? 0,
      machineMb,
      durationsMs: [...(existing?.durationsMs ?? [])],
      requiredDurationMs: existing?.requiredDurationMs ?? 0,
      candidateSignature: true,
    }
    await this.flush()
  }

  private dayBucket(): DailyCounter {
    const date = utcDateKey(this.now())
    return (this.daily[date] ??= emptyDaily())
  }

  addPsiSample(pressure: number) {
    const bucket = this.dayBucket()
    bucket.psiTotalSamples += 1
    if (pressure >= 20) bucket.psiHighSamples += 1
  }

  async recordPsiSample(pressure: number) {
    this.addPsiSample(pressure)
    await this.flush()
  }

  addWaitMs(waitMs: number) {
    if (!(waitMs > 0) || !Number.isFinite(waitMs)) return
    this.dayBucket().waitMs += Math.round(waitMs)
  }

  async recordWaitMs(waitMs: number) {
    if (!(waitMs > 0) || !Number.isFinite(waitMs)) return
    this.addWaitMs(waitMs)
    await this.flush()
  }

  addExit75(count = 1) {
    if (!(count > 0) || !Number.isFinite(count)) return
    this.dayBucket().exit75Count += Math.round(count)
  }

  async recordExit75(count = 1) {
    if (!(count > 0) || !Number.isFinite(count)) return
    this.addExit75(count)
    await this.flush()
  }

  async flush() {
    const cutoff = utcDateKey(this.now() - DAILY_RETENTION_DAYS * DAY_MS)
    for (const date of Object.keys(this.daily))
      if (date < cutoff) delete this.daily[date]

    const payload: CostsFile = { keys: this.records, daily: this.daily }
    const json = JSON.stringify(payload)
    const write = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
      await writeFile(`${this.file}.tmp`, json, { mode: 0o600 })
      await rename(`${this.file}.tmp`, this.file)
    })
    this.writing = write.catch(() => undefined)
    await write
  }

  limits(reserveMb: number) {
    return Object.entries(this.records)
      .filter(
        ([, value]) =>
          value.requiredMb > 0 &&
          value.machineMb > 0 &&
          value.requiredMb > value.machineMb - reserveMb
      )
      .map(([key, value]) => ({
        key,
        ...value,
        reason: `${key} needs ${(value.requiredMb / 1024).toFixed(1)} GB; this machine has ${(value.machineMb / 1024).toFixed(1)} GB`,
      }))
  }

  stats(sinceDays = 7): HeavyCostStats {
    const days = Math.max(1, Math.floor(sinceDays))
    const todayStr = utcDateKey(this.now())
    const todayStartMs = Date.parse(`${todayStr}T00:00:00.000Z`)
    const cutoffDate = utcDateKey(todayStartMs - (days - 1) * DAY_MS)

    const daily: DailyCostStats[] = Object.entries(this.daily)
      .filter(([date]) => date >= cutoffDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counter]) => ({
        date,
        waitMs: counter.waitMs,
        waitMinutes: Math.round((counter.waitMs / 60_000) * 100) / 100,
        exit75Count: counter.exit75Count,
        psiHighSamples: counter.psiHighSamples,
        psiTotalSamples: counter.psiTotalSamples,
        psiHighShare:
          counter.psiTotalSamples > 0
            ? counter.psiHighSamples / counter.psiTotalSamples
            : 0,
      }))

    const totals = daily.reduce(
      (acc, day) => {
        acc.waitMs += day.waitMs
        acc.exit75Count += day.exit75Count
        acc.psiHighSamples += day.psiHighSamples
        acc.psiTotalSamples += day.psiTotalSamples
        return acc
      },
      emptyDaily()
    )

    const keys: KeyCostStats[] = Object.entries(this.records)
      .map(([key, record]) => ({
        key,
        peaksMb: [...record.peaksMb],
        requiredMb: record.requiredMb,
        machineMb: record.machineMb,
        durationsMs: [...record.durationsMs],
        requiredDurationMs: record.requiredDurationMs,
        candidateSignature: Boolean(
          record.candidateSignature || key.startsWith('observed:')
        ),
      }))
      .sort((a, b) => b.requiredMb - a.requiredMb || a.key.localeCompare(b.key))

    return {
      sinceDays: days,
      keys,
      candidateSignatures: keys.filter((entry) => entry.candidateSignature),
      daily,
      totals: {
        ...totals,
        waitMinutes: Math.round((totals.waitMs / 60_000) * 100) / 100,
        psiHighShare:
          totals.psiTotalSamples > 0
            ? totals.psiHighSamples / totals.psiTotalSamples
            : 0,
      },
    }
  }

  /** The statistics the fleet shows for this machine: the `heavy stats` data, bounded. */
  machineStats(sinceDays: number, reserveMb: number): MachineHeavyStats {
    const stats = this.stats(sinceDays)
    return {
      sinceDays: stats.sinceDays,
      computedAt: Math.floor(this.now() / 1000),
      keys: stats.keys
        .filter((entry) => !entry.candidateSignature)
        .slice(0, 100)
        .map((entry) => ({
          key: entry.key,
          p90PeakMb: entry.requiredMb,
          p90DurationMs: entry.requiredDurationMs,
          samples: Math.max(entry.peaksMb.length, entry.durationsMs.length),
          machineMb: entry.machineMb,
        })),
      cannotFit: this.limits(reserveMb)
        .slice(0, 100)
        .map((entry) => ({ key: entry.key, reason: entry.reason })),
      daily: stats.daily.map((day) => ({
        date: day.date,
        waitMinutes: day.waitMinutes,
        exit75Count: day.exit75Count,
      })),
      totals: {
        waitMinutes: stats.totals.waitMinutes,
        exit75Count: stats.totals.exit75Count,
      },
    }
  }
}
