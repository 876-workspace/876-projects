import type { StatusFilterOption } from '@876/ui/status-filter-heading'

import type { MilestoneStatus } from '@876/projects-ui/status-options'
export {
  resolveMilestoneStatusFilter,
  milestoneQueryStatus,
  type MilestoneStatus,
  type MilestoneFilterStatus,
} from '@876/projects-ui/status-options'

/**
 * `Active` is the aggregate default for the Milestones list: it maps to the
 * `open` milestone lifecycle state, which is the milestone's only nonterminal
 * state. Offering it alongside the exact states keeps the header consistent
 * with the Issues, Projects and Cycles lists.
 */
export const MILESTONE_STATUS_OPTIONS: StatusFilterOption[] = [
  { value: 'all', label: 'All milestones', headingLabel: 'All Milestones' },
  { value: 'active', label: 'Active', headingLabel: 'Active Milestones' },
  {
    value: 'completed',
    label: 'Completed',
    headingLabel: 'Completed Milestones',
  },
  { value: 'canceled', label: 'Canceled', headingLabel: 'Canceled Milestones' },
]

const MILESTONE_STATUSES: readonly string[] = ['open', 'completed', 'canceled']

export function isMilestoneStatus(
  status: string | undefined
): status is MilestoneStatus {
  if (!status) return false
  return MILESTONE_STATUSES.includes(status)
}
