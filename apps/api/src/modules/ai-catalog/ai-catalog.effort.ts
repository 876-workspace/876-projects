import { resolveCanonicalReasoningEffort } from '@876/projects/ai-runtime'

/**
 * Splits a canonical effort suffix (`-<effort>`) from a raw model identifier.
 * Only suffixes recognised by `resolveCanonicalReasoningEffort` are split.
 */
export function splitEffortSuffix(
  identifier: string
): { base: string; effort: string } | null {
  const trimmed = identifier.trim()
  const lastDash = trimmed.lastIndexOf('-')
  if (lastDash <= 0 || lastDash === trimmed.length - 1) return null
  const base = trimmed.slice(0, lastDash)
  const suffix = trimmed.slice(lastDash + 1)
  const { canonical } = resolveCanonicalReasoningEffort(suffix)
  if (!canonical) return null
  return { base, effort: canonical }
}

/**
 * Extracts an implied canonical effort from a harness model binding's
 * `impliedOptions` JSON object, if present.
 */
export function extractImpliedEffort(binding: unknown): string | null {
  if (!binding || typeof binding !== 'object' || !('impliedOptions' in binding))
    return null
  const impliedOptions = (binding as { impliedOptions?: unknown })
    .impliedOptions
  if (
    !impliedOptions ||
    typeof impliedOptions !== 'object' ||
    Array.isArray(impliedOptions)
  )
    return null
  const effort = (impliedOptions as Record<string, unknown>)['effort']
  if (typeof effort !== 'string' || !effort.trim()) return null
  return resolveCanonicalReasoningEffort(effort).canonical
}
