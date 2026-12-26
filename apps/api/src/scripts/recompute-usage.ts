/**
 * Recompute ExecutionUsage and the daily totals of every execution, or of those
 * with usage since a date.
 *
 * Usage:
 *   pnpm --filter @876/projects-api usage:recompute [--since YYYY-MM-DD] [--apply]
 *
 * Default is a dry run that counts how many executions would change. Pass --apply
 * to write them. It reads in pages of 200 and writes one execution at a time, so
 * it can be stopped and started again: what is up to date is not written twice.
 */
import { pathToFileURL } from 'node:url'
import { Prisma } from '../db/generated/prisma/client.js'
import { disconnectDb, prisma } from '../db/index.js'
import {
  assignMissingFunding,
  lockExecutions,
} from '../modules/delivery/delivery.usage-records.js'
import {
  isUsageOutdated,
  recomputeExecutionUsage,
} from '../modules/delivery/delivery.usage.js'

const DEFAULT_PAGE_SIZE = 200

export type RecomputeUsageArgs = {
  since: string | null
  apply: boolean
}

export type RecomputeUsageResult = {
  apply: boolean
  since: string | null
  pages: number
  examined: number
  /** Executions that changed, or would change without --apply. */
  changed: number
}

function parseCalendarDateSeconds(value: string): bigint {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid --since date "${value}". Expected YYYY-MM-DD.`)
  }
  const ms = Date.parse(`${value}T00:00:00.000Z`)
  if (
    !Number.isFinite(ms) ||
    new Date(ms).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`Invalid --since calendar date "${value}".`)
  }
  return BigInt(Math.floor(ms / 1000))
}

export function parseRecomputeUsageArgs(
  argv: readonly string[]
): RecomputeUsageArgs {
  let apply = false
  let since: string | null = null

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    if (arg === '--apply') {
      apply = true
    } else if (arg.startsWith('--since=')) {
      since = arg.slice('--since='.length)
    } else if (arg === '--since' && argv[i + 1]) {
      since = argv[++i]!
    } else {
      throw new Error(`Unsupported argument: ${arg}`)
    }
  }

  if (since !== null) {
    parseCalendarDateSeconds(since)
  }

  return { since, apply }
}

/** Returns whether the execution was, or is, out of date. */
async function bringUpToDate(
  tenantId: string,
  executionId: string,
  apply: boolean
): Promise<boolean> {
  // Records of the earlier reader say nothing about their payment.
  const funded = await assignMissingFunding(tenantId, executionId, apply)
  if (!apply)
    return funded > 0 || (await isUsageOutdated(tenantId, executionId))
  return prisma.$transaction(
    async (tx) => {
      await lockExecutions(tx, tenantId, [executionId])
      if (!(await isUsageOutdated(tenantId, executionId, tx))) return false
      await recomputeExecutionUsage(tenantId, executionId, {}, tx)
      return true
    },
    { timeout: 30_000, maxWait: 10_000 }
  )
}

export async function recomputeUsageBackfill(options: {
  since?: string | null
  apply: boolean
  pageSize?: number
}): Promise<RecomputeUsageResult> {
  const since = options.since ?? null
  const sinceSeconds = since ? parseCalendarDateSeconds(since) : null
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE

  let lastTenantId: string | null = null
  let lastExecutionId: string | null = null
  let pages = 0
  let examined = 0
  let changed = 0

  for (;;) {
    const after: Prisma.Sql =
      lastTenantId !== null && lastExecutionId !== null
        ? Prisma.sql`AND (tenant_id, execution_id) > (${lastTenantId}, ${lastExecutionId})`
        : Prisma.empty
    // Daily totals too: an execution whose records are gone loses them.
    const rows = await prisma.$queryRaw<
      { tenant_id: string; execution_id: string }[]
    >(Prisma.sql`
      SELECT tenant_id, execution_id FROM projects_usage_observations
      WHERE ${sinceSeconds === null ? Prisma.sql`true` : Prisma.sql`observed_at >= ${sinceSeconds}`} ${after}
      UNION
      SELECT tenant_id, execution_id FROM projects_usage_daily_totals
      WHERE ${since === null ? Prisma.sql`true` : Prisma.sql`day >= ${since}`} ${after}
      ORDER BY tenant_id ASC, execution_id ASC
      LIMIT ${pageSize}
    `)

    if (rows.length === 0) break
    pages += 1
    examined += rows.length

    for (const row of rows)
      if (await bringUpToDate(row.tenant_id, row.execution_id, options.apply))
        changed += 1

    const last = rows[rows.length - 1]!
    lastTenantId = last.tenant_id
    lastExecutionId = last.execution_id

    if (rows.length < pageSize) break
  }

  return {
    apply: options.apply,
    since,
    pages,
    examined,
    changed,
  }
}

async function main(): Promise<void> {
  try {
    const args = parseRecomputeUsageArgs(process.argv.slice(2))
    const result = await recomputeUsageBackfill(args)
    console.log(JSON.stringify(result))
  } catch (error) {
    console.error('Usage recompute failed:', error)
    process.exitCode = 1
  } finally {
    await disconnectDb()
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  await main()
}
