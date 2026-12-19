import {
  DOCS_ENFORCEMENTS,
  docsEnforcementRank,
  type DocsEnforcement,
  type DocsPolicyFloor,
  type DocsPolicySource,
} from '@876/projects/contracts'

export const ENFORCEMENT_LABELS: Record<DocsEnforcement, string> = {
  disabled: 'Disabled',
  advisory: 'Advisory: report gaps',
  required: 'Required: draft and validate before the Issue closes',
  strict: 'Strict: also checked on the pull request',
}

export const SCOPE_LABELS = {
  contracts: 'Public contracts',
  all: 'Every required page',
} as const

export const DEPTH_LABELS = {
  basic: 'Basic',
  standard: 'Standard',
  extensive: 'Extensive',
} as const

export const PROFILE_LABELS = {
  stripe: 'Stripe style',
  general: 'General',
} as const

export const VISIBILITY_LABELS = {
  internal: 'Internal',
  customer: 'Customers',
} as const

export const SOURCE_LABELS: Record<DocsPolicySource, string> = {
  project: 'Set for this project',
  organization: 'Inherited from the organization',
  'built-in': 'Built-in default',
}

/** Enforcement values a project may choose under the organization floor. */
export function enforcementOptions(
  floor: DocsPolicyFloor | null
): DocsEnforcement[] {
  if (!floor) return DOCS_ENFORCEMENTS.filter((value) => value !== 'disabled')
  return DOCS_ENFORCEMENTS.filter((value) =>
    value === 'disabled'
      ? floor.allowDisabled
      : docsEnforcementRank(value) >= docsEnforcementRank(floor.enforcement)
  )
}

/** Scope values a project may choose under the organization floor. */
export function scopeOptions(
  floor: DocsPolicyFloor | null
): Array<keyof typeof SCOPE_LABELS> {
  return floor?.scope === 'all' ? ['all'] : ['contracts', 'all']
}
