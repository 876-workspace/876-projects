export type PreferenceProfile = {
  key: string
  name: string
  description: string
  values: Record<string, unknown>
}

export const PREFERENCE_PROFILES: readonly PreferenceProfile[] = [
  {
    key: 'standard',
    name: 'Standard',
    description: 'The 876 defaults.',
    values: {},
  },
  {
    key: 'detailed-engineering',
    name: 'Detailed engineering',
    description:
      'Exhaustive plans and briefs, structured reports, plans kept on the work branch.',
    values: {
      'plans.detailLevel': 'exhaustive',
      'briefs.detailLevel': 'exhaustive',
      'reports.style': 'structured',
      'planning.repoStorage': 'during-work',
    },
  },
  {
    key: 'minimal-reporting',
    name: 'Minimal reporting',
    description: 'Agents choose the level of detail; reports stay adaptive.',
    values: {
      'plans.detailLevel': 'adaptive',
      'briefs.detailLevel': 'adaptive',
      'reports.style': 'adaptive',
    },
  },
]

export function findPreferenceProfile(key: string) {
  return PREFERENCE_PROFILES.find((p) => p.key === key)
}
