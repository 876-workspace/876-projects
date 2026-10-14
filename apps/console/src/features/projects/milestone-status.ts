import type { StatusFilterOption } from '@876/ui/status-filter-heading'

export type MilestoneStatus = 'open' | 'completed' | 'canceled'
export type MilestoneFilterStatus = MilestoneStatus | 'all'

export const MILESTONE_STATUS_OPTIONS: StatusFilterOption[] = [
  { value: 'all', label: 'All milestones', headingLabel: 'All Milestones' },
  { value: 'open', label: 'Open', headingLabel: 'Open Milestones' },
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
