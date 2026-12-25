import type { SystemViewDefinition, ViewCondition } from '../schemas.js'

type StandardView = Omit<SystemViewDefinition, 'definition' | 'section'> & {
  conditions?: ViewCondition[]
  /** Its own columns, where the list's usual ones do not fit. */
  columns?: string[]
}

/** A standard view: every condition it runs is listed here (nothing is added silently). */
export function standardView({
  conditions = [],
  columns,
  ...view
}: StandardView): SystemViewDefinition {
  return {
    ...view,
    section: 'Default views',
    definition: {
      ...(conditions.length > 0
        ? { filter: { logic: 'and', conditions } }
        : {}),
      ...(columns ? { columns } : {}),
    },
  }
}

/** A standard view whose heading is also its name in the menu. */
export const listView = (
  id: string,
  label: string,
  description: string,
  conditions?: ViewCondition[],
  options: Pick<StandardView, 'columns' | 'placement'> = {}
) =>
  standardView({
    id,
    label,
    headingLabel: label,
    description,
    ...(conditions ? { conditions } : {}),
    ...options,
  })

export const isAnyOf = (field: string, ...value: string[]): ViewCondition => ({
  field,
  operator: 'is-any-of',
  value,
})

export const isMine = (field: string): ViewCondition => ({
  field,
  operator: 'has-any',
  value: 'current-user',
})

export const isTrue = (field: string): ViewCondition => ({
  field,
  operator: 'is',
  value: true,
})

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
