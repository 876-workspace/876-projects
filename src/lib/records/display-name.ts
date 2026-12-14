/**
 * A record reference keeps its ID for links, actions and persistence. Visible
 * labels come from authorized display data or an explicit, human fallback.
 */
export function recordDisplayName(
  candidate: string | null | undefined,
  fallback: string,
  internalId?: string | null
): string {
  const name = typeof candidate === 'string' ? candidate.trim() : ''
  return name && name !== internalId?.trim() ? name : fallback
}
