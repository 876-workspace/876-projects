'use client'

import { useState } from 'react'

import { Badge } from '@/components/ui/components/badge'
import { Button } from '@/components/ui/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/components/dialog'
import { Textarea } from '@/components/ui/components/textarea'

import { formatMinutesToHMM } from './duration.js'
import type { TimeEntryRow } from './shared.js'

export type ApprovalDayTotal = {
  date: string
  minutes: number
}

export type ApprovalDetailProps = {
  workerName: string
  periodLabel: string
  totalMinutes: number
  minutesByDay: readonly ApprovalDayTotal[]
  entries: readonly TimeEntryRow[]
  entriesHref: string
  onApprove: () => void
  onReject: (reason: string) => void
  className?: string
}

/**
 * One worker's submitted timesheet: header, totals, per-day hours, entries,
 * and the approve/reject decision. Reject requires a reason; approving locks
 * the timesheet host-side. Entries link out through `entriesHref`.
 */
export function ApprovalDetail({
  workerName,
  periodLabel,
  totalMinutes,
  minutesByDay,
  entries,
  entriesHref,
  onApprove,
  onReject,
  className,
}: ApprovalDetailProps) {
  const [rejectOpen, setRejectOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(false)

  function submitReject() {
    if (reason.trim() === '') {
      setReasonError(true)
      return
    }
    onReject(reason.trim())
    setRejectOpen(false)
  }

  return (
    <div className={className}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{workerName}</h2>
            <p className="text-muted-foreground text-sm">
              {periodLabel} · {formatMinutesToHMM(totalMinutes)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRejectOpen(true)
                setReason('')
                setReasonError(false)
              }}
            >
              Reject
            </Button>
            <Button type="button" onClick={onApprove}>
              Approve &amp; lock
            </Button>
          </div>
        </div>

        <div>
          <h3 className="text-muted-foreground text-xs">Hours per day</h3>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            {minutesByDay.map((day) => (
              <div key={day.date} className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{day.date}</dt>
                <dd className="tabular-nums">{formatMinutesToHMM(day.minutes)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <h3 className="text-muted-foreground text-xs">Entries</h3>
          {entries.length === 0 ? (
            <p className="mt-1 text-sm">No entries in this period.</p>
          ) : (
            <ul className="mt-1 divide-y">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <a
                      href={`${entriesHref}/${entry.id}`}
                      className="truncate text-sm font-medium hover:underline"
                    >
                      {entry.contextLabel}
                    </a>
                    <p className="text-muted-foreground text-xs">
                      {entry.workDate} · {entry.workerLabel}
                    </p>
                  </div>
                  <span className="text-sm tabular-nums">
                    {entry.durationMinutes !== null
                      ? formatMinutesToHMM(entry.durationMinutes)
                      : '—'}
                  </span>
                  <Badge variant="secondary">{entry.approvalStatus}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent aria-label="Reject timesheet">
          <DialogHeader>
            <DialogTitle>Reject timesheet</DialogTitle>
            <DialogDescription>
              The worker sees this reason on their timesheet.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label="Rejection reason"
            rows={3}
            value={reason}
            aria-invalid={reasonError}
            onChange={(event) => {
              setReason(event.target.value)
              setReasonError(false)
            }}
          />
          {reasonError ? (
            <p role="alert" className="text-destructive text-xs">
              A reason is required to reject.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={submitReject}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
