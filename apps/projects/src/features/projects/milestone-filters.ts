import type { MilestoneSearchParams, MilestoneStatus } from '@/types/planning'

const MILESTONE_STATUSES = new Set<MilestoneStatus>([
  'open',
  'completed',
  'canceled',
])

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function parseMilestoneFilters(params: MilestoneSearchParams) {
  const project = first(params.project)?.trim() || undefined
  const statusValue = first(params.status)?.trim()
  const status =
    statusValue && MILESTONE_STATUSES.has(statusValue as MilestoneStatus)
      ? (statusValue as MilestoneStatus)
      : 'open'

  return {
    project,
    status,
    values: {
      project: project ?? '',
      status: status ?? 'all',
    },
  }
}
