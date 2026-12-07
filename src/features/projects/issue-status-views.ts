import type { WorkflowState } from '@876/projects/contracts'

export const ISSUE_STATUS_VIEWS = [
  { value: 'active', label: 'Active issues' },
  { value: 'started', label: 'In progress issues' },
  { value: 'completed', label: 'Completed issues' },
  { value: 'canceled', label: 'Canceled issues' },
  { value: 'all', label: 'All issues' },
] as const

export type IssueStatusViewValue = (typeof ISSUE_STATUS_VIEWS)[number]['value']

const ACTIVE_WORKFLOW_CATEGORIES = new Set<string>([
  'backlog',
  'unstarted',
  'started',
])

/**
 * Maps an issue list status view (`active`, `started`, `completed`, `canceled`,
 * `all`) onto workflow state IDs across every visible team scope.
 * Returns `undefined` for `all` so the query stays unfiltered.
 */
export function resolveIssueStatusIds(
  statusView: string,
  scopedStates: readonly Pick<WorkflowState, 'id' | 'category'>[]
): string[] | undefined {
  if (statusView === 'all') return undefined
  return scopedStates
    .filter((state) =>
      statusView === 'active'
        ? ACTIVE_WORKFLOW_CATEGORIES.has(state.category)
        : state.category === statusView
    )
    .map((state) => state.id)
}
