import { isDeepStrictEqual } from 'node:util'

export const CATALOG_SOURCE_PRIORITIES = {
  manual: 1000,
  'provider-api': 900,
  harness: 800,
  aggregator: 700,
  seed: 500,
  runtime: 100,
} as const

export function catalogSourcePriority(
  sourceKey: string | null | undefined
): number {
  if (!sourceKey || sourceKey === 'seed' || sourceKey === 'legacy-code-catalog')
    return CATALOG_SOURCE_PRIORITIES.seed
  if (sourceKey === 'manual') return CATALOG_SOURCE_PRIORITIES.manual
  if (sourceKey === 'runtime-observation')
    return CATALOG_SOURCE_PRIORITIES.runtime
  // Unknown discovery sources outrank bootstrap until explicitly classified.
  return CATALOG_SOURCE_PRIORITIES.aggregator
}

export type CatalogMergeOutcome =
  'created' | 'updated' | 'unchanged' | 'conflicted' | 'skipped-by-precedence'

function missing(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

function sameValue(left: unknown, right: unknown): boolean {
  return isDeepStrictEqual(left, right)
}

export function mergeCatalogEntity<T extends object>(input: {
  existing: Partial<T> | null
  incoming: T
  existingSource?: string | null
  incomingSource?: string | null
  existingSourcePriority?: number
  incomingSourcePriority?: number
  identityFields?: readonly (keyof T)[]
}): { data: T; outcome: CatalogMergeOutcome } {
  const { existing, incoming } = input
  if (!existing) return { data: incoming, outcome: 'created' }
  if (
    input.identityFields?.some(
      (key) =>
        existing[key] !== undefined && !sameValue(existing[key], incoming[key])
    )
  )
    return { data: incoming, outcome: 'conflicted' }
  const lowerConfidence =
    (input.incomingSourcePriority ??
      catalogSourcePriority(input.incomingSource)) <
    (input.existingSourcePriority ??
      catalogSourcePriority(input.existingSource))
  const data = { ...incoming }
  let changed = false
  for (const key of Object.keys(incoming) as (keyof T)[]) {
    const preserve =
      key === 'id' ||
      key === 'createdAt' ||
      (key === 'firstSeenAt' && !missing(existing[key])) ||
      (lowerConfidence && !missing(existing[key]))
    if (preserve && existing[key] !== undefined) data[key] = existing[key]
    if (
      !['id', 'createdAt', 'updatedAt', 'lastSeenAt'].includes(String(key)) &&
      !sameValue(existing[key], data[key])
    )
      changed = true
  }
  return {
    data,
    outcome: changed
      ? 'updated'
      : lowerConfidence
        ? 'skipped-by-precedence'
        : 'unchanged',
  }
}
