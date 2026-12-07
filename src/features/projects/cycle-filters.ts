import type { CycleSearchParams, CycleStatus } from '@/types/planning'

const CYCLE_STATUSES = new Set<CycleStatus>(['upcoming', 'active', 'completed'])

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function parseCycleFilters(params: CycleSearchParams) {
  const project = first(params.project)?.trim() || undefined
  const statusValue = first(params.status)?.trim()
  // Active is the list's default: an absent value means Active, `all` is the
  // explicit opt-out, and anything unrecognised falls back to Active.
  const status: CycleStatus | undefined =
    statusValue === 'all'
      ? undefined
      : statusValue && CYCLE_STATUSES.has(statusValue as CycleStatus)
        ? (statusValue as CycleStatus)
        : 'active'

  return {
    project,
    status,
    values: {
      project: project ?? '',
      status: status ?? 'all',
    },
  }
}

export const CYCLE_STATUS_OPTIONS = [
  { value: 'active', label: 'Active cycles' },
  { value: 'upcoming', label: 'Upcoming cycles' },
  { value: 'completed', label: 'Completed cycles' },
  { value: 'all', label: 'All cycles' },
]
