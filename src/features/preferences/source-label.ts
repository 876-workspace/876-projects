import type { ResolvedPreference } from '@876/projects'

const SOURCE_LABELS: Record<ResolvedPreference['source'], string> = {
  default: 'Default',
  organization: 'Organization',
  team: 'Team',
  project: 'This project',
  user: 'You',
  edition: 'Your plan',
}

export function sourceLabel(
  p: Pick<ResolvedPreference, 'source' | 'lockedBy'>
): string {
  const label = SOURCE_LABELS[p.source] ?? p.source
  return p.lockedBy ? `${label} · locked` : label
}
