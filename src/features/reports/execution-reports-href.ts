import { encodeFilterParam, type ViewCondition } from '@876/projects/views'

/** The parts of a report breakdown that the execution report list filters by. */
const FIELDS = new Set(['model', 'provider', 'harness', 'route'])

/** The execution reports behind one row of a breakdown; null without a filter. */
export function executionReportsHref({
  dimension,
  key,
  role,
  projectId,
}: {
  dimension: string
  key: string
  role?: string
  projectId?: string
}): string | null {
  if (!FIELDS.has(dimension) || key === 'unknown') return null
  const conditions: ViewCondition[] = [
    { field: dimension, operator: 'has-any', value: [key] },
  ]
  if (role)
    conditions.push({ field: 'role', operator: 'is-any-of', value: [role] })
  if (projectId)
    conditions.push({
      field: 'project',
      operator: 'has-any',
      value: [projectId],
    })
  const filter = encodeFilterParam({ logic: 'and', conditions })
  return `/reports/runs?${new URLSearchParams({ filter })}`
}
