import type { Issue, IssueOrder } from '@876/projects/contracts'

export type IssuesGridSortKey =
  | 'updated-desc'
  | 'created-desc'
  | 'priority-desc'
  | 'due-asc'
  | 'estimate-desc'
  | 'title-asc'
  | 'identifier-asc'
  | 'manual'

export const ISSUES_GRID_SORT_OPTIONS: readonly {
  value: IssuesGridSortKey
  label: string
}[] = [
  { value: 'updated-desc', label: 'Recently updated' },
  { value: 'created-desc', label: 'Recently created' },
  { value: 'priority-desc', label: 'Priority' },
  { value: 'due-asc', label: 'Due date (earliest)' },
  { value: 'estimate-desc', label: 'Estimate (highest)' },
  { value: 'title-asc', label: 'Title (A–Z)' },
  { value: 'identifier-asc', label: 'ID' },
  { value: 'manual', label: 'Manual order' },
] as const

export type IssuesGridFooterStats = {
  recordCount: number
  estimatedCount: number
  estimateSum: number | null
  estimateAverage: number | null
  subIssuesSum: number
  hasSubIssues: boolean
}

const PRIORITY_RANK: Readonly<Record<string, number>> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
}

export function issuesSortKeyFromOrder(order: IssueOrder): IssuesGridSortKey {
  switch (order) {
    case 'created':
      return 'created-desc'
    case 'priority':
      return 'priority-desc'
    case 'manual':
      return 'manual'
    case 'updated':
    default:
      return 'updated-desc'
  }
}

export function sortIssuesGridRows(
  issues: readonly Issue[],
  sortKey: IssuesGridSortKey
): Issue[] {
  if (sortKey === 'manual') return [...issues]
  const copy = [...issues]
  copy.sort((left, right) => {
    switch (sortKey) {
      case 'created-desc':
        return right.createdAt - left.createdAt
      case 'priority-desc':
        return (
          (PRIORITY_RANK[left.priority] ?? 99) -
            (PRIORITY_RANK[right.priority] ?? 99) ||
          right.updatedAt - left.updatedAt
        )
      case 'due-asc':
        return (
          (left.dueDate ?? Number.MAX_SAFE_INTEGER) -
            (right.dueDate ?? Number.MAX_SAFE_INTEGER) ||
          right.updatedAt - left.updatedAt
        )
      case 'estimate-desc':
        return (
          (right.estimate ?? -1) - (left.estimate ?? -1) ||
          right.updatedAt - left.updatedAt
        )
      case 'title-asc':
        return left.title.localeCompare(right.title)
      case 'identifier-asc':
        return (
          left.projectKey.localeCompare(right.projectKey) ||
          left.number - right.number
        )
      case 'updated-desc':
      default:
        return right.updatedAt - left.updatedAt
    }
  })
  return copy
}

/** Computes footer count, sums, and averages strictly from the loaded page. */
export function computeIssuesGridFooter(
  issues: readonly Issue[]
): IssuesGridFooterStats {
  let estimatedCount = 0
  let estimateSum = 0
  let subIssuesSum = 0

  for (const issue of issues) {
    if (issue.estimate !== null && Number.isFinite(issue.estimate)) {
      estimatedCount += 1
      estimateSum += issue.estimate
    }
    if (Number.isFinite(issue.subIssueCount) && issue.subIssueCount > 0) {
      subIssuesSum += issue.subIssueCount
    }
  }

  return {
    recordCount: issues.length,
    estimatedCount,
    estimateSum: estimatedCount > 0 ? estimateSum : null,
    estimateAverage:
      estimatedCount > 0 ? estimateSum / estimatedCount : null,
    subIssuesSum,
    hasSubIssues: subIssuesSum > 0,
  }
}

export function formatEstimateNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return Number.isInteger(value)
    ? value.toLocaleString('en-US')
    : value.toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
      })
}

export function initialsForAssignee(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}
