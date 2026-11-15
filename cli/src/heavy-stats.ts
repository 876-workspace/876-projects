import { totalmem } from 'node:os'
import { join } from 'node:path'

import { daemonPaths } from '@876/projects/agent-daemon'

import type { CliOutput } from './cli.js'
import {
  Costs,
  type HeavyCostStats,
  type KeyCostStats,
} from './daemon/costs.js'
import { memoryReserveMb } from './daemon/queue.js'
import type { HostEnvironment } from './env.js'

const MAX_SINCE_DAYS = 365
const DEFAULT_SINCE_DAYS = 7

export interface HeavyStatsOptions {
  sinceDays: number
  json: boolean
}

export interface HeavyStatsDependencies {
  costsFile?: string
  reserveMb?: number
  now?: () => number
}

function parseSinceDays(raw: string): number {
  const match = /^(\d+(?:\.\d+)?)(h|d)$/.exec(raw)
  if (!match) {
    throw new Error(
      `Invalid --since duration "${raw}" (expected e.g. 7d or 24h)`
    )
  }
  const amount = Number(match[1])
  const unit = match[2]
  const days = unit === 'h' ? amount / 24 : amount
  if (!Number.isFinite(days) || days <= 0 || days > MAX_SINCE_DAYS) {
    throw new Error(
      `Invalid --since duration "${raw}" (must be > 0 and <= ${MAX_SINCE_DAYS}d)`
    )
  }
  return Math.max(1, Math.ceil(days))
}

/** Parses CLI flags for `eight76 heavy stats`. */
export function parseHeavyStatsArgs(args: string[]): HeavyStatsOptions {
  let sinceDays: number | undefined
  let json = false

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg === '--since') {
      const value = args[index + 1]
      if (!value || value.startsWith('-')) {
        throw new Error('Missing value for --since (expected e.g. 7d or 24h)')
      }
      if (sinceDays !== undefined) {
        throw new Error('Duplicate --since option')
      }
      sinceDays = parseSinceDays(value)
      index += 1
      continue
    }
    if (arg.startsWith('--since=')) {
      if (sinceDays !== undefined) {
        throw new Error('Duplicate --since option')
      }
      sinceDays = parseSinceDays(arg.slice('--since='.length))
      continue
    }
    throw new Error(`Unknown heavy stats option: ${arg}`)
  }

  return { sinceDays: sinceDays ?? DEFAULT_SINCE_DAYS, json }
}

function formatMbAndGb(mb: number): string {
  if (!(mb > 0)) return 'n/a'
  return `${Math.round(mb)} MB (${(mb / 1024).toFixed(1)} GB)`
}

function formatDuration(ms: number): string {
  if (!(ms > 0)) return 'n/a'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return seconds > 0 ? `${minutes}m${seconds}s` : `${minutes}m`
  }
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  return minutes > 0 ? `${hours}h${minutes}m` : `${hours}h`
}

function formatKeyLine(entry: KeyCostStats): string {
  const samples = Math.max(entry.peaksMb.length, entry.durationsMs.length)
  if (!(entry.requiredMb > 0) && !(entry.requiredDurationMs > 0)) {
    return `  ${entry.key}: observed on ${(entry.machineMb / 1024).toFixed(1)} GB machine (no peak recorded)`
  }
  return `  ${entry.key}: p90 peak ${formatMbAndGb(entry.requiredMb)}, p90 duration ${formatDuration(entry.requiredDurationMs)}, machine ${(entry.machineMb / 1024).toFixed(1)} GB (${samples} samples)`
}

/** Formats heavy job statistics, cannot-fit limits, daily metrics, and candidate signatures. */
export function formatHeavyStats(
  stats: HeavyCostStats,
  cannotFit: ReturnType<Costs['limits']>
): string {
  const regularKeys = stats.keys.filter((entry) => !entry.candidateSignature)
  const lines: string[] = [
    `Heavy work stats (last ${stats.sinceDays}d)`,
    '',
    `Keys (${regularKeys.length}):`,
  ]

  if (regularKeys.length === 0) {
    lines.push('  (none)')
  } else {
    for (const entry of regularKeys) {
      lines.push(formatKeyLine(entry))
    }
  }

  lines.push('', `Cannot-fit keys (${cannotFit.length}):`)
  if (cannotFit.length === 0) {
    lines.push('  (none)')
  } else {
    for (const entry of cannotFit) {
      lines.push(`  cannot-fit: ${entry.reason}`)
    }
  }

  lines.push('', 'Daily metrics (wait min, exit 75, memory PSI >= 20):')
  if (stats.daily.length === 0) {
    lines.push(`  (no daily samples in last ${stats.sinceDays}d)`)
  } else {
    for (const day of stats.daily) {
      const psiPct = (day.psiHighShare * 100).toFixed(1)
      lines.push(
        `  ${day.date}: wait=${day.waitMinutes}m, exit75=${day.exit75Count}, psi>=20=${psiPct}% (${day.psiHighSamples}/${day.psiTotalSamples})`
      )
    }
  }

  const avgWaitMin =
    Math.round((stats.totals.waitMinutes / stats.sinceDays) * 100) / 100
  const totalPsiPct = (stats.totals.psiHighShare * 100).toFixed(1)
  lines.push(
    `Totals (${stats.sinceDays}d): wait=${stats.totals.waitMinutes}m (${avgWaitMin}m/day), exit75=${stats.totals.exit75Count}, psi>=20=${totalPsiPct}% (${stats.totals.psiHighSamples}/${stats.totals.psiTotalSamples})`
  )

  lines.push(
    '',
    `Candidate observed signatures (${stats.candidateSignatures.length}):`
  )
  if (stats.candidateSignatures.length === 0) {
    lines.push('  (none)')
  } else {
    for (const entry of stats.candidateSignatures) {
      lines.push(formatKeyLine(entry))
    }
  }

  return lines.join('\n')
}

/** Runs `eight76 heavy stats [--since 7d] [--json]`. */
export async function commandHeavyStats(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  dependencies: HeavyStatsDependencies = {}
): Promise<number> {
  let options: HeavyStatsOptions
  try {
    options = parseHeavyStatsArgs(args)
  } catch (error) {
    out.log((error as Error).message)
    return 1
  }

  const costsFile =
    dependencies.costsFile ??
    join(daemonPaths(env.homeDir, process.env).dir, 'costs.json')
  const reserveMb =
    dependencies.reserveMb ?? memoryReserveMb(totalmem() / 1024 / 1024)
  const costs = new Costs(costsFile, dependencies.now)
  try {
    await costs.load()
  } catch (error) {
    out.log(
      `Failed to load heavy stats: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }

  const stats = costs.stats(options.sinceDays)
  const cannotFit = costs.limits(reserveMb)

  if (options.json) {
    out.log(JSON.stringify({ stats, cannotFit }, null, 2))
    return 0
  }

  out.log(formatHeavyStats(stats, cannotFit))
  return 0
}
