import type {
  FilterNode,
  FilterScalar,
  ReportDefinition,
  ReportFilter,
} from '@876/projects/reports'
import { humanize } from './format'

export type FilterOption = { value: string; label: string }
export type FilterOptions = Partial<Record<string, FilterOption[]>>

const options = (values: string[]) =>
  values.map((value) => ({ value, label: humanize(value) }))

/** Choices for the enum filters whose definitions carry no option list. */
export const ENUM_OPTIONS: FilterOptions = {
  'status-category': options([
    'backlog',
    'unstarted',
    'started',
    'completed',
    'canceled',
  ]),
  priority: options(['urgent', 'high', 'medium', 'low', 'none']),
  health: options(['on-track', 'at-risk', 'off-track', 'unknown']),
}

export function filterOptionsFor(
  filter: ReportFilter,
  extra: FilterOptions
): FilterOption[] | null {
  if (filter.options) return filter.options
  if (filter.type === 'boolean')
    return [
      { value: 'true', label: 'Yes' },
      { value: 'false', label: 'No' },
    ]
  return extra[filter.key] ?? ENUM_OPTIONS[filter.key] ?? null
}

type Leaf = Extract<FilterNode, { field: string }>

function leaves(node: FilterNode): Leaf[] | null {
  if ('field' in node) return [node]
  if ('or' in node) return null
  const found: Leaf[] = []
  for (const child of node.and) {
    const nested = leaves(child)
    if (!nested) return null
    found.push(...nested)
  }
  return found
}

/**
 * The filter tree as one text value per field. `null` when the tree holds
 * something the form cannot edit (an `or`, another operator, a repeated field),
 * so applying the form never silently rewrites a shared link.
 */
export function filterValuesOf(
  node: FilterNode | undefined
): Record<string, string> | null {
  if (!node) return {}
  const found = leaves(node)
  if (!found) return null
  const values: Record<string, string> = {}
  for (const leaf of found) {
    if ((leaf.op !== 'eq' && leaf.op !== 'in') || leaf.field in values)
      return null
    values[leaf.field] = [leaf.value].flat().map(String).join(',')
  }
  return values
}

function typed(filter: ReportFilter, text: string): FilterScalar {
  if (filter.type === 'boolean') return text === 'true'
  if (filter.type === 'number') return Number(text)
  return text
}

/** The filter tree for the form's values; comma-separated values mean any of them. */
export function filterTreeOf(
  definition: ReportDefinition,
  values: Readonly<Record<string, string>>
): FilterNode | undefined {
  const nodes: FilterNode[] = definition.filters.flatMap(
    (filter): FilterNode[] => {
      const parts = (values[filter.key] ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
      if (parts.length === 0) return []
      const list = parts.map((part) => typed(filter, part))
      if (list.length > 1 && filter.operators.includes('in'))
        return [{ field: filter.key, op: 'in' as const, value: list }]
      return [{ field: filter.key, op: 'eq' as const, value: list[0]! }]
    }
  )
  if (nodes.length === 0) return undefined
  return nodes.length === 1 ? nodes[0] : { and: nodes }
}
