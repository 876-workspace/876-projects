import type { AgentRouteHealth } from '@876/projects/route-health'
import { usageReadingAge } from '@876/projects/usage-ledger'
import { createBucketMap, type BucketMap } from './buckets.js'
import { sameAccountRef } from '@876/projects'

/**
 * Whether a route is suspended. A model matches through its bucket, so one
 * Sonnet failure suspends Opus on the same account but not a model in another
 * bucket; `null`/`*` account or model is a wildcard.
 */
export function isRouteSuspended(
  harness: string,
  accountRef: string | undefined | null,
  model: string | undefined | null,
  suspendedRoutes: AgentRouteHealth[] = [],
  now: number = Math.floor(Date.now() / 1000),
  buckets: BucketMap = createBucketMap(),
  /** This install's scope; a sign-in refusal recorded on another install never matches. */
  install?: string
): { suspended: boolean; record?: AgentRouteHealth } {
  const bucket = buckets.bucketOf(harness, model)
  for (const record of suspendedRoutes) {
    if (record.status !== 'suspended') continue
    if (record.resetAt !== null && record.resetAt <= now) continue
    if (
      record.reason === 'quota' &&
      record.resetAt === null &&
      usageReadingAge(record.observedAt, now).stale
    )
      continue
    if (record.harnessKey !== harness) continue

    const accountMatches =
      record.accountRef === null ||
      record.accountRef === '*' ||
      sameAccountRef(record.accountRef, accountRef) ||
      record.accountRef === (accountRef ?? null) ||
      (!record.accountRef && !accountRef)

    const modelMatches = record.bucket?.startsWith('install:')
      ? record.bucket === install
      : record.bucket
      ? record.bucket === bucket
      : record.model === null ||
        record.model === '*' ||
        record.model === (model ?? null) ||
        (!record.model && !model) ||
        (record.reason === 'quota' &&
          !!record.model &&
          !!model &&
          buckets.bucketOf(harness, record.model) === bucket)

    if (accountMatches && modelMatches) {
      return { suspended: true, record }
    }
  }
  return { suspended: false }
}
