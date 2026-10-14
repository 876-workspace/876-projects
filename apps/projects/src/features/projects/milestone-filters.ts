import type { MilestoneSearchParams } from '@/types/planning'
import {
  resolveMilestoneStatusFilter,
  milestoneQueryStatus,
  type MilestoneFilterStatus,
} from '@876/projects-ui/status-options'
export {
  resolveMilestoneStatusFilter,
  milestoneQueryStatus,
  type MilestoneFilterStatus,
} from '@876/projects-ui/status-options'

export type MilestoneFilterOption = {
  value: MilestoneFilterStatus
  label: string
}

export const MILESTONE_FILTER_OPTIONS: MilestoneFilterOption[] = [
  { value: 'active', label: 'Active' },
  { value: 'all', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'canceled', label: 'Canceled' },
]

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function parseMilestoneFilters(params: MilestoneSearchParams) {
  const project = first(params.project)?.trim() || undefined
  const filterStatus = resolveMilestoneStatusFilter(
    first(params.status)?.trim()
  )

  return {
    project,
    status: milestoneQueryStatus(filterStatus),
    filterStatus,
    values: {
      project: project ?? '',
      status: filterStatus,
    },
  }
}
