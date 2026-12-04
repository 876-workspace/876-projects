import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

import seed from './buckets.json' with { type: 'json' }

/**
 * Buckets are data: the quota a set of models shares on one harness. The seed
 * map ships with the CLI and `~/.876/buckets.json` rows are consulted first,
 * so a new bucket is a row, never code.
 */
const windowSchema = z.strictObject({
  kind: z.string().min(1),
  minutes: z.number().int().positive(),
})
const rowSchema = z.strictObject({
  harness: z.string().min(1),
  models: z.array(z.string().min(1)).min(1),
  bucket: z.string().min(1),
  windows: z.array(windowSchema),
  /** Only a hint and a prefill for an account's keep-alive setting; never what a ping runs with. */
  suggestedPing: z
    .strictObject({
      model: z.string().min(1),
      effort: z.enum(['low', 'medium', 'high']).optional(),
    })
    .optional(),
})
export type BucketRow = z.infer<typeof rowSchema>
export type BucketWindow = z.infer<typeof windowSchema>
const rowsSchema = z.array(rowSchema)

export const SEED_BUCKET_ROWS: BucketRow[] = rowsSchema.parse(seed)

/** The suggested ping of each of a harness's buckets; the first row per bucket wins (overrides first). */
export function suggestedPings(
  buckets: BucketMap,
  harness: string
): Array<{ bucket: string; model: string; effort?: string }> {
  const seen = new Set<string>()
  return buckets.rows().flatMap((row) => {
    if (row.harness !== harness || !row.suggestedPing || seen.has(row.bucket))
      return []
    seen.add(row.bucket)
    return [{ bucket: row.bucket, ...row.suggestedPing }]
  })
}

/** The override file's rows, or none when it is absent or invalid. */
export function readBucketOverrides(homeDir: string): BucketRow[] {
  try {
    const parsed = rowsSchema.safeParse(
      JSON.parse(readFileSync(join(homeDir, '.876', 'buckets.json'), 'utf8'))
    )
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

const globToRegExp = (glob: string): RegExp =>
  new RegExp(
    `^${glob
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
    'i'
  )

export type BucketMap = {
  /** Every row, overrides first. */
  rows(): BucketRow[]
  /** The row a model falls in, or null for a harness with no rows. */
  rowFor(harness: string, model: string | null | undefined): BucketRow | null
  /** The bucket name, falling back to the harness itself. */
  bucketOf(harness: string, model: string | null | undefined): string
  windowsOf(harness: string, bucket: string): BucketWindow[]
}

export function createBucketMap(
  overrides: readonly BucketRow[] = []
): BucketMap {
  const rows = [...overrides, ...SEED_BUCKET_ROWS].map((row) => ({
    row,
    patterns: row.models.map(globToRegExp),
  }))
  const rowFor: BucketMap['rowFor'] = (harness, model) => {
    const name = model ?? ''
    return (
      rows.find(
        (entry) =>
          entry.row.harness === harness &&
          entry.patterns.some((pattern) => pattern.test(name))
      )?.row ?? null
    )
  }
  return {
    rows: () => rows.map((entry) => entry.row),
    rowFor,
    bucketOf: (harness, model) => rowFor(harness, model)?.bucket ?? harness,
    windowsOf: (harness, bucket) =>
      rows.find(
        (entry) => entry.row.harness === harness && entry.row.bucket === bucket
      )?.row.windows ?? [],
  }
}

/** The window kind for a window length: `five_hour`, `weekly`, otherwise `<n>m`. */
export function windowKindFromMinutes(minutes: number): string {
  if (minutes === 300) return 'five_hour'
  if (minutes === 10080) return 'weekly'
  return `${minutes}m`
}

/**
 * The window a reset time most likely belongs to: the shortest window that can
 * hold the remaining time, else the longest. `inferred` is true unless the
 * bucket has one window only.
 */
export function inferWindowKind(
  windows: readonly BucketWindow[],
  secondsUntilReset: number
): { kind: string; inferred: boolean } | null {
  if (!windows.length) return null
  const ordered = [...windows].sort((a, b) => a.minutes - b.minutes)
  const fit =
    ordered.find((window) => secondsUntilReset <= window.minutes * 60) ??
    ordered[ordered.length - 1]!
  return { kind: fit.kind, inferred: ordered.length > 1 }
}

/** Two buckets whose resets fall this close together are probably one bucket. */
export const BUCKET_SUSPECT_SECONDS = 2

export function suspectBucketPairs(
  resets: ReadonlyArray<{ bucket: string; resetsAt: number }>
): Array<[string, string]> {
  const pairs: Array<[string, string]> = []
  for (let i = 0; i < resets.length; i++)
    for (let j = i + 1; j < resets.length; j++) {
      const a = resets[i]!
      const b = resets[j]!
      if (
        a.bucket !== b.bucket &&
        Math.abs(a.resetsAt - b.resetsAt) <= BUCKET_SUSPECT_SECONDS
      )
        pairs.push([a.bucket, b.bucket])
    }
  return pairs
}
