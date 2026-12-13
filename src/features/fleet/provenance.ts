export type Provenance = 'managed' | 'observed' | 'unknown'

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  managed: 'Managed',
  observed: 'Observed',
  unknown: 'Self-reported',
}

export const PROVENANCE_HINTS: Record<Provenance, string> = {
  managed: 'Started and supervised by this workspace.',
  observed: 'Found running on the machine; not started by this workspace.',
  unknown: 'Reported by the agent itself; no machine record confirms it.',
}

/** A session's runtime authority (`projects`, `observed`, `external`) as the three words people see. */
export function sessionProvenance(
  authority: string | null | undefined
): Provenance {
  if (authority === 'projects') return 'managed'
  if (authority === 'observed') return 'observed'
  return 'unknown'
}

/** A fleet agent's provenance (`managed`, `observed`, `reported`) as the same three words. */
export function agentProvenance(
  provenance: 'managed' | 'reported' | 'observed'
): Provenance {
  return provenance === 'reported' ? 'unknown' : provenance
}
