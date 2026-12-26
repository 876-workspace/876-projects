/**
 * Recompute ExecutionUsage rollups for executions with observations since a date.
 *
 * Usage:
 *   pnpm --filter @876/projects-api usage:recompute [--since YYYY-MM-DD] [--apply]
 *
 * Default is a dry run that counts matching executions in pages of 200 without
 * mutating ExecutionUsage. Pass --apply to run recomputeExecutionUsage for each.
 */
import { pathToFileURL } from 'node:url'
import { Prisma } from '../db/generated/prisma/client.js'
import { disconnectDb, prisma } from '../db/index.js'
import { assignMissingFunding } from '../modules/delivery/delivery.usage-records.js'
import { recomputeExecutionUsage } from '../modules/delivery/delivery.usage.js'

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
  recomputed: number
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
  let recomputed = 0

  for (;;) {
    const conditions: Prisma.Sql[] = []
    if (sinceSeconds !== null) {
      conditions.push(Prisma.sql`observed_at >= ${sinceSeconds}`)
    }
    if (lastTenantId !== null && lastExecutionId !== null) {
      conditions.push(
        Prisma.sql`(tenant_id, execution_id) > (${lastTenantId}, ${lastExecutionId})`
      )
    }

    const whereClause = conditions.length
      ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty
    const rows = await prisma.$queryRaw<
      { tenant_id: string; execution_id: string }[]
    >(Prisma.sql`
      SELECT DISTINCT tenant_id, execution_id
      FROM projects_usage_observations
      ${whereClause}
      ORDER BY tenant_id ASC, execution_id ASC
      LIMIT ${pageSize}
    `)

    if (rows.length === 0) break
    pages += 1
    examined += rows.length

    if (options.apply) {
      for (const row of rows) {
        // Records of the earlier reader say nothing about their payment.
        await assignMissingFunding(row.tenant_id, row.execution_id)
        await recomputeExecutionUsage(row.tenant_id, row.execution_id)
        recomputed += 1
      }
    }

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
    recomputed,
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
