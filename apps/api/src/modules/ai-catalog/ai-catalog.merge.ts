import { isDeepStrictEqual } from 'node:util'

export const CATALOG_SOURCE_PRIORITIES = {
  manual: 1000,
  'provider-api': 900,
  harness: 800,
  'models-dev': 750,
  aggregator: 700,
  openrouter: 650,
  huggingface: 600,
  seed: 500,
  runtime: 100,
} as const

export function catalogSourcePriority(
  sourceKey: string | null | undefined
): number {
  if (!sourceKey || sourceKey === 'seed' || sourceKey === 'legacy-code-catalog')
    return CATALOG_SOURCE_PRIORITIES.seed
  if (sourceKey === 'manual') return CATALOG_SOURCE_PRIORITIES.manual
  if (sourceKey === 'models-dev') return CATALOG_SOURCE_PRIORITIES['models-dev']
  if (sourceKey === 'openrouter') return CATALOG_SOURCE_PRIORITIES.openrouter
  if (sourceKey === 'huggingface') return CATALOG_SOURCE_PRIORITIES.huggingface
  if (sourceKey === 'runtime-observation')
    return CATALOG_SOURCE_PRIORITIES.runtime
  // Unknown discovery sources outrank bootstrap until explicitly classified.
  return CATALOG_SOURCE_PRIORITIES.aggregator
}

/**
 * Whether an incoming harness-scoped row may repoint an existing row to a
 * different model. The seed owns the harness bindings and harness aliases it
 * declares, so it repoints rows stored by itself or by a lower source; a row
 * a higher source stored keeps its target and the write is a conflict.
 */
export function mayRetargetHarnessRow(input: {
  incomingSource: string | null | undefined
  incomingSourcePriority?: number
  existingSource: string | null | undefined
  existingSourcePriority?: number
}): boolean {
  if (
    catalogSourcePriority(input.incomingSource) !==
    CATALOG_SOURCE_PRIORITIES.seed
  )
    return false
  return (
    (input.incomingSourcePriority ??
      catalogSourcePriority(input.incomingSource)) >=
    (input.existingSourcePriority ??
      catalogSourcePriority(input.existingSource))
  )
}

export type CatalogMergeResult =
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
  /** A stored row: any field may hold null or a wider stored type. */
  existing: { [K in keyof T]?: unknown } | null
  incoming: T
  existingSource?: string | null
  incomingSource?: string | null
  existingSourcePriority?: number
  incomingSourcePriority?: number
  identityFields?: readonly (keyof T)[]
}): { data: T; result: CatalogMergeResult } {
  const { existing, incoming } = input
  if (!existing) return { data: incoming, result: 'created' }
  if (
    input.identityFields?.some(
      (key) =>
        existing[key] !== undefined && !sameValue(existing[key], incoming[key])
    )
  )
    return { data: incoming, result: 'conflicted' }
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
    if (preserve && existing[key] !== undefined)
      data[key] = existing[key] as T[keyof T]
    if (
      !['id', 'createdAt', 'updatedAt', 'lastSeenAt'].includes(String(key)) &&
      !sameValue(existing[key], data[key])
    )
      changed = true
  }
  return {
    data,
    result: changed
      ? 'updated'
      : lowerConfidence
        ? 'skipped-by-precedence'
        : 'unchanged',
  }
}

export const MANUAL_OVERRIDE_MODEL_FIELDS = [
  'name',
  'description',
  'lifecycle',
  'deprecatedAt',
  'replacementModelKey',
] as const

export type ManualModelOverrides = {
  name?: string
  description?: string | null
  lifecycle?: string
  deprecatedAt?: number | null
  replacementModelKey?: string | null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function applyManualOverrides<
  T extends {
    name?: string
    description?: string | null
    lifecycle?: string
    deprecatedAt?: bigint | number | null
    metadata?: unknown
  },
>(row: T): T {
  if (!isPlainObject(row.metadata)) return row
  const overrides = row.metadata['manualOverrides']
  if (!isPlainObject(overrides)) return row

  const next: Record<string, unknown> = { ...row }
  const nextMeta: Record<string, unknown> = { ...row.metadata }
  let changed = false

  if (
    Object.prototype.hasOwnProperty.call(overrides, 'name') &&
    typeof overrides['name'] === 'string' &&
    overrides['name'].trim().length > 0
  ) {
    next['name'] = overrides['name']
    changed = true
  }
  if (
    Object.prototype.hasOwnProperty.call(overrides, 'description') &&
    (typeof overrides['description'] === 'string' ||
      overrides['description'] === null)
  ) {
    next['description'] = overrides['description']
    changed = true
  }
  if (
    Object.prototype.hasOwnProperty.call(overrides, 'lifecycle') &&
    typeof overrides['lifecycle'] === 'string' &&
    overrides['lifecycle'].trim().length > 0
  ) {
    next['lifecycle'] = overrides['lifecycle']
    changed = true
  }
  if (Object.prototype.hasOwnProperty.call(overrides, 'deprecatedAt')) {
    const raw = overrides['deprecatedAt']
    if (raw === null) {
      next['deprecatedAt'] = null
      changed = true
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      next['deprecatedAt'] = BigInt(Math.trunc(raw))
      changed = true
    } else if (typeof raw === 'bigint') {
      next['deprecatedAt'] = raw
      changed = true
    }
  }
  if (Object.prototype.hasOwnProperty.call(overrides, 'replacementModelKey')) {
    const raw = overrides['replacementModelKey']
    if (raw === null || typeof raw === 'string') {
      nextMeta['replacementModelKey'] = raw
      next['metadata'] = nextMeta
      changed = true
    }
  }

  return changed ? (next as T) : row
}
