'use client'

import { useMemo } from 'react'

import { Badge } from '@/components/ui/components/badge'
import { FormRow } from '@/components/ui/components/form-row'
import { Input } from '@/components/ui/components/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/components/native-select'

import type { ApprovalStatus } from './shared.js'

import { formatMinutesToHMM } from './duration.js'

export type ApprovalListRow = {
  workerId: string
  workerName: string
  minutes: number
  status: ApprovalStatus
  detailHref: string
}

export type ApprovalListProps = {
  rows: readonly ApprovalListRow[]
  periodLabel: string
  prevPeriodHref: string
  nextPeriodHref: string
  statusFilter: 'all' | ApprovalStatus
  onStatusFilterChange: (status: 'all' | ApprovalStatus) => void
  searchQuery: string
  onSearchChange: (query: string) => void
  className?: string
}

/**
 * Approval inbox: one row per worker with hours, status badge, and a host
 * `detailHref`. Period steps are hrefs; status/search are controlled props
 * the host owns. Rows filter by the query locally for instant feedback.
 */
export function ApprovalList({
  rows,
  periodLabel,
  prevPeriodHref,
  nextPeriodHref,
  statusFilter,
  onStatusFilterChange,
  searchQuery,
  onSearchChange,
  className,
}: ApprovalListProps) {
  const visible = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return rows.filter(
      (row) =>
        (statusFilter === 'all' || row.status === statusFilter) &&
        (query === '' || row.workerName.toLowerCase().includes(query))
    )
  }, [rows, statusFilter, searchQuery])

  return (
    <div className={className}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <a
              href={prevPeriodHref}
              aria-label="Previous period"
              className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
            >
              ←
            </a>
            <h2 className="text-sm font-semibold">{periodLabel}</h2>
            <a
              href={nextPeriodHref}
              aria-label="Next period"
              className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
            >
              →
            </a>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="sm:flex-1">
            <FormRow htmlFor="approval-search" label="Search">
              <Input
                id="approval-search"
                type="search"
                placeholder="Worker name"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </FormRow>
          </div>
          <div className="sm:w-52">
            <FormRow htmlFor="approval-status" label="Status">
              <NativeSelect
                id="approval-status"
                value={statusFilter}
                onChange={(event) =>
                  onStatusFilterChange(
                    event.target.value as 'all' | ApprovalStatus
                  )
                }
              >
                <NativeSelectOption value="all">All</NativeSelectOption>
                <NativeSelectOption value="draft">Draft</NativeSelectOption>
                <NativeSelectOption value="submitted">Submitted</NativeSelectOption>
                <NativeSelectOption value="approved">Approved</NativeSelectOption>
                <NativeSelectOption value="rejected">Rejected</NativeSelectOption>
              </NativeSelect>
            </FormRow>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="text-muted-foreground text-sm">No timesheets found.</p>
        ) : (
          <ul className="divide-y">
            {visible.map((row) => (
              <li key={row.workerId} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <a
                    href={row.detailHref}
                    className="truncate text-sm font-medium hover:underline"
                  >
                    {row.workerName}
                  </a>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {formatMinutesToHMM(row.minutes)}
                  </p>
                </div>
                <Badge
                  variant={
                    row.status === 'approved'
                      ? 'success'
                      : row.status === 'rejected'
                        ? 'destructive'
                        : row.status === 'submitted'
                          ? 'info'
                          : 'secondary'
                  }
                >
                  {row.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
