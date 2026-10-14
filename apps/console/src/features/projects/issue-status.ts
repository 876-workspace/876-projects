import {
  isIssueStatus,
  ISSUE_STATUS_OPTIONS,
  type IssueFilterStatus,
} from '@876/projects-ui/status-options'

export { ISSUE_STATUS_OPTIONS, isIssueStatus, type IssueFilterStatus }

/**
 * The Issues list status filter, resolved from the URL. Active is the default
 * when the parameter is absent or unrecognised; `all` is the explicit
 * "no filter" option, written as `?status=all`.
 */
export function resolveIssueStatusFilter(
  value: string | null | undefined
): IssueFilterStatus {
  const candidate = value ?? undefined
  return candidate === 'all'
    ? 'all'
    : isIssueStatus(candidate)
      ? candidate
      : 'active'
}
