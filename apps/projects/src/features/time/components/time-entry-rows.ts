import type { TimeEntry } from '@876/time'
import type { DataTableSkeletonColumn } from '@876/ui/data-table-skeleton'

import type { TimeEntryLookups } from '@/types/time'

export type ProjectsTimeRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

export function timeEntryProjectId(entry: TimeEntry): string {
  if (entry.parentContextId) return entry.parentContextId
  if (entry.contextResource === 'project' && entry.contextId) return entry.contextId
  return entry.contextId ?? ''
}

export function timeEntryIssueId(entry: TimeEntry): string | null {
  if (entry.contextResource === 'work-item' && entry.contextId) return entry.contextId
  return null
}

export function toApprovalStatus(value: string): TimeEntry['approvalStatus'] {
  if (value === 'submitted' || value === 'approved' || value === 'rejected') return value
  return 'draft'
}

export function toContextLabel(
  entry: TimeEntry,
  lookups: TimeEntryLookups
): string {
  const projectId = timeEntryProjectId(entry)
  const issueId = timeEntryIssueId(entry)
  const projectName = lookups.projectNames.get(projectId) ?? projectId
  if (issueId) {
    const title = lookups.issueTitles.get(issueId) ?? issueId
    return `${projectName} · ${title}`
  }
  return projectName
}

export function toTimeEntryRows(
  entries: readonly TimeEntry[],
  lookups: TimeEntryLookups,
  workerLabels: Readonly<Record<string, string>> = {}
): ProjectsTimeRow[] {
  return entries.map((entry) => {
    const locked = entry.approvalStatus === 'submitted' || entry.approvalStatus === 'approved'
    return {
      ...entry,
      approvalStatus: toApprovalStatus(entry.approvalStatus),
      contextLabel: toContextLabel(entry, lookups),
      workerLabel: workerLabels[entry.workerId] ?? entry.workerId,
      locked,
    }
  })
}

export const TIME_ENTRY_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Date', width: '120px' },
  { label: 'Context', width: '200px' },
  { label: 'Duration', width: '90px' },
  { label: 'Worker', width: '140px' },
  { label: 'Status', cell: 'badge', width: '110px' },
  { label: 'Actions', srOnly: true, width: '60px' },
]
