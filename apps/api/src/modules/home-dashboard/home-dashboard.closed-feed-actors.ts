import type {
  AiHarness,
  AiModel,
  RecentlyCompleted,
} from '@876/projects/contracts'
import {
  cleanRawModelIdentifier,
  resolveAiIdentity,
  resolveHarnessKey,
} from '@876/projects/shared/ai-branding/index'
import { splitEffortSuffix } from '../ai-catalog/ai-catalog.effort.js'

type Agent = Extract<
  RecentlyCompleted['rows'][number]['actor'],
  { kind: 'agent' }
>
export type CloserCatalog = {
  models?: readonly Pick<AiModel, 'key' | 'name' | 'aliases'>[]
  harnesses?: readonly Pick<AiHarness, 'key' | 'name'>[]
}
export type ClosingPerson = {
  userId: string
  name: string
  avatar: string | null
}

function stripEffort(value: string): string {
  return splitEffortSuffix(value)?.base ?? value
}

export function resolveHarness(
  harnessKey: string | null,
  harnesses: readonly Pick<AiHarness, 'key' | 'name'>[] = []
): Agent['harness'] {
  const raw = harnessKey?.trim()
  if (!raw) return null
  const canonical = resolveHarnessKey(raw)
  const catalogMatch = harnesses.find(
    (entry) => entry.key === raw || entry.key === canonical
  )
  if (catalogMatch) {
    const name = catalogMatch.name.trim()
    return name ? { key: catalogMatch.key, name } : null
  }
  const identity = resolveAiIdentity({ harness: raw })
  if (identity.harness.iconKey !== null) {
    return { key: identity.harness.key, name: identity.harness.name }
  }
  return null
}

/**
 * The feed names the model selected when the work was launched. Observed
 * runtime identity can be revised later (or report a harness default).
 * Unmanaged work has no launch provenance, so use the recorded runtime.
 */
export function resolveClosingModel(
  work: Parameters<typeof resolveModel>[0] & { launchModelKey?: string | null },
  models: Parameters<typeof resolveModel>[1] = []
): Agent['model'] | null {
  if (work.launchModelKey?.trim()) {
    const selected = resolveModel(
      {
        modelKey: work.launchModelKey,
        canonicalModelKey: null,
        rawModelIdentifier: null,
      },
      models
    )
    if (selected) return selected
  }
  return resolveModel(work, models)
}

export function resolveModel(
  work: {
    modelKey: string | null
    canonicalModelKey: string | null
    rawModelIdentifier: string | null
  },
  models: readonly Pick<AiModel, 'key' | 'name' | 'aliases'>[] = []
): Agent['model'] | null {
  const canonical = work.canonicalModelKey?.trim() || null
  const key = work.modelKey?.trim() || null
  const raw = work.rawModelIdentifier?.trim() || null
  if (!canonical && !key && !raw) return null

  const cleanedRaw = raw ? cleanRawModelIdentifier(raw) : null
  const strippedCanonical = canonical ? stripEffort(canonical) : null
  const strippedKey = key ? stripEffort(key) : null
  const strippedRaw = cleanedRaw ? stripEffort(cleanedRaw) : null

  const catalogMatch =
    models.find(
      (entry) =>
        (canonical !== null && entry.key === canonical) ||
        (strippedCanonical !== null && entry.key === strippedCanonical) ||
        (key !== null && entry.key === key) ||
        (strippedKey !== null && entry.key === strippedKey) ||
        (raw !== null && entry.key === raw) ||
        (strippedRaw !== null && entry.key === strippedRaw)
    ) ??
    models.find((entry) =>
      entry.aliases.some(
        (alias) =>
          (raw !== null && alias === raw) ||
          (strippedRaw !== null && alias === strippedRaw) ||
          (key !== null && alias === key) ||
          (strippedKey !== null && alias === strippedKey) ||
          (canonical !== null && alias === canonical) ||
          (strippedCanonical !== null && alias === strippedCanonical)
      )
    )

  const rawMatchesCatalogue =
    !raw ||
    !catalogMatch ||
    raw === catalogMatch.key ||
    strippedRaw === catalogMatch.key ||
    catalogMatch.aliases.some((alias) => alias === raw || alias === strippedRaw)

  if (catalogMatch && rawMatchesCatalogue) {
    const name = catalogMatch.name.trim()
    return name ? { key: catalogMatch.key, name } : null
  }

  const candidate = strippedRaw ?? strippedCanonical ?? strippedKey
  if (!candidate) return null
  const identity = resolveAiIdentity({ model: candidate })
  if (identity.model.iconKey !== null) {
    return {
      key: rawMatchesCatalogue
        ? (strippedCanonical ?? strippedKey ?? identity.model.key)
        : identity.model.key,
      name: identity.model.name,
    }
  }
  return null
}
