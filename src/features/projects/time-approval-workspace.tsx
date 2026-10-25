'use client'

import { useState } from 'react'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { ApprovalDetail } from '@/features/time/ui/approval-detail'
import { ApprovalList, type ApprovalListRow } from '@/features/time/ui/approval-list'

export type ProjectsApprovalRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

export type TimeApprovalWorkspaceProps = {
  rows: readonly ApprovalListRow[]
  periodLabel: string
  prevPeriodHref: string
  nextPeriodHref: string
  detail: {
    workerName: string
    periodLabel: string
    totalMinutes: number
    minutesByDay: readonly { date: string; minutes: number }[]
    entries: readonly ProjectsApprovalRow[]
    entriesHref: string
  } | null
  onApprove: () => void
  onReject: (reason: string) => void
}

export function TimeApprovalWorkspace({
  rows,
  periodLabel,
  prevPeriodHref,
  nextPeriodHref,
  detail,
  onApprove,
  onReject,
}: TimeApprovalWorkspaceProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'submitted' | 'approved' | 'rejected'>('all')
  const [searchQuery, setSearchQuery] = useState('')

  return (
    <div className="space-y-6">
      <ApprovalList
        rows={rows}
        periodLabel={periodLabel}
        prevPeriodHref={prevPeriodHref}
        nextPeriodHref={nextPeriodHref}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />
      {detail ? (
        <ApprovalDetail
          workerName={detail.workerName}
          periodLabel={detail.periodLabel}
          totalMinutes={detail.totalMinutes}
          minutesByDay={detail.minutesByDay}
          entries={detail.entries}
          entriesHref={detail.entriesHref}
          onApprove={onApprove}
          onReject={onReject}
        />
      ) : null}
    </div>
  )
}
