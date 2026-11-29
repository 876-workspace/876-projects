const REASONING_EFFORT_LABELS: Record<string, string> = {
  none: 'None',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'XHigh',
  max: 'Max',
  ultra: 'Ultra',
}

/** Unknown levels retain their label without pretending to have a rank. */
export function reasoningEffortOrdinal(value: string): number | undefined {
  const index = Object.keys(REASONING_EFFORT_LABELS).indexOf(
    value.trim().toLowerCase()
  )
  return index < 0 ? undefined : index
}

/** How full the effort ring is: none is empty, max and beyond are full. */
export function reasoningEffortFraction(value: string): number | undefined {
  const ordinal = reasoningEffortOrdinal(value)
  if (ordinal === undefined) return undefined
  return Math.min(1, ordinal / (reasoningEffortOrdinal('max') ?? 6))
}

// Human-readable reasoning effort for Live surfaces. Known values use
// reviewed labels (xhigh keeps its semantic XHigh capitalization);
// unknown values are humanized conservatively without changing storage.
export function formatReasoningEffortLabel(value: string): string {
  const trimmed = value.trim()
  const key = trimmed.toLowerCase()
  if (Object.hasOwn(REASONING_EFFORT_LABELS, key))
    return REASONING_EFFORT_LABELS[key]!
  return trimmed
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part[0]?.toLocaleUpperCase()}${part.slice(1)}`)
    .join(' ')
}
