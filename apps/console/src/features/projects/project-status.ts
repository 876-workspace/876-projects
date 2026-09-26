import {
  isProjectStatus,
  PROJECT_STATUS_OPTIONS,
  type ProjectFilterStatus,
} from '@876/projects-ui/status-options'

export { PROJECT_STATUS_OPTIONS, isProjectStatus, type ProjectFilterStatus }

/**
 * The Projects list status filter, resolved from the URL. Active is the default
 * when the parameter is absent or unrecognised; `all` is the explicit
 * "no filter" option, written as `?status=all`.
 */
export function resolveProjectStatusFilter(
  value: string | null | undefined
): ProjectFilterStatus {
  const candidate = value ?? undefined
  return candidate === 'all'
    ? 'all'
    : isProjectStatus(candidate)
      ? candidate
      : 'active'
}
