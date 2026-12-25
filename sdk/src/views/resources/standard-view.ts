import type { SystemViewDefinition, ViewCondition } from '../schemas.js'

/** A standard view: every condition it runs is listed here (nothing is added silently). */
export function standardView({
  conditions = [],
  ...view
}: Omit<SystemViewDefinition, 'definition' | 'section'> & {
  conditions?: ViewCondition[]
}): SystemViewDefinition {
  return {
    ...view,
    section: 'Default views',
    definition:
      conditions.length > 0 ? { filter: { logic: 'and', conditions } } : {},
  }
}

export const LIST_VIEW_CAPABILITIES = {
  filter: true,
  sort: true,
  columns: true,
  grouping: true,
  density: true,
  savedViews: true,
  counts: true,
  export: false,
} as const
