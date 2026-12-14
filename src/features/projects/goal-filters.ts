import type { GoalSearchParams } from '@/types/planning'
import {
  resolveGoalStatusFilter,
  goalQueryStatus,
  type GoalFilterStatus,
} from '@/features/projects/status-options'
export {
  resolveGoalStatusFilter,
  goalQueryStatus,
  type GoalFilterStatus,
} from '@/features/projects/status-options'

export type GoalFilterOption = {
  value: GoalFilterStatus
  label: string
}

export const GOAL_FILTER_OPTIONS: GoalFilterOption[] = [
  { value: 'active', label: 'Active' },
  { value: 'all', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'canceled', label: 'Canceled' },
]

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function parseGoalFilters(params: GoalSearchParams) {
  const project = first(params.project)?.trim() || undefined
  const filterStatus = resolveGoalStatusFilter(
    first(params.status)?.trim()
  )

  return {
    project,
    ...(first(params.teamId)?.trim() ? { teamId: first(params.teamId)!.trim() } : {}),
    ...(first(params.ownerUserId)?.trim() ? { ownerUserId: first(params.ownerUserId)!.trim() } : {}),
    status: goalQueryStatus(filterStatus),
    filterStatus,
    values: {
      project: project ?? '',
      status: filterStatus,
    },
  }
}
