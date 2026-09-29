'use client'

import type { Timesheet } from '@876/time'
import { TimesheetStatus } from '@876/time-ui/timesheet-status'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { Button } from '@876/ui/button'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { ClientResult } from '@/types/client'
import { timeClient } from '@/lib/client/time'

import { toApprovalStatus } from './time-entry-rows'
import type { TimesheetSummaryEntry } from './time-summary-rows'

type Props = {
  timesheet: Timesheet
  entries: readonly TimesheetSummaryEntry[]
  isOwner: boolean
  canApprove: boolean
  submittedBy?: string | null
  decidedBy?: string | null
}

export function TimesheetCard({
  timesheet,
  entries,
  isOwner,
  canApprove,
  submittedBy = null,
  decidedBy = null,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const status = toApprovalStatus(timesheet.status)
  const locked = status === 'approved' || status === 'submitted'
  const totalMinutes = entries.reduce((sum, entry) => sum + entry.durationMinutes, 0)

  async function run(action: () => Promise<ClientResult<unknown>>, fallback: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await action()
    setPending(false)
    if (result.error || !result.data) {
      setError(result.error ?? { code: 'projects/timesheet-update-failed', message: fallback })
      return
    }
    setRejecting(false)
    setReason('')
    router.refresh()
  }

  function submit() {
    return run(() => timeClient.submitTimesheet(timesheet.id), 'The timesheet could not be submitted.')
  }

  const canSubmit = status === 'draft' && isOwner
  const canRecall = status === 'submitted' && isOwner
  const canDecide = status === 'submitted' && canApprove && !isOwner

  return (
    <div className="876-card space-y-3 p-5">
      {error ? <AppError title="The timesheet was not updated" error={error} variant="banner" /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">
            {timesheet.periodStart} – {timesheet.periodEnd}
          </p>
          <p className="text-muted-foreground text-xs">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'} · {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
            {submittedBy ? ` · by ${submittedBy}` : ''}
            {decidedBy ? ` · decided by ${decidedBy}` : ''}
          </p>
        </div>
        <TimesheetStatus status={status} locked={locked} />
      </div>
      <ul className="divide-y text-sm">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate">{entry.projectName}</span>
            <span className="tabular-nums">{Math.floor(entry.durationMinutes / 60)}h {entry.durationMinutes % 60}m</span>
          </li>
        ))}
      </ul>
      {rejecting && canDecide ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Rejection reason"
            placeholder="Reason for rejection"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="h-8 w-64 rounded border px-2 text-sm"
          />
          <Button variant="ghost" size="sm" onClick={() => { setRejecting(false); setReason('') }}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={reason.trim().length === 0 || pending}
            onClick={() => run(() => timeClient.rejectTimesheet(timesheet.id, reason.trim()), 'The timesheet could not be rejected.')}
          >
            Reject
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {canSubmit ? (
            <Button variant="info" size="sm" disabled={pending} onClick={submit}>
              Submit
            </Button>
          ) : null}
          {canRecall ? (
            <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => timeClient.recallTimesheet(timesheet.id), 'The timesheet could not be recalled.')}>
              Recall
            </Button>
          ) : null}
          {canDecide ? (
            <>
              <Button variant="info" size="sm" disabled={pending} onClick={() => run(() => timeClient.approveTimesheet(timesheet.id), 'The timesheet could not be approved.')}>
                Approve & lock
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </>
          ) : null}
          {status === 'rejected' && isOwner ? (
            <Button variant="info" size="sm" disabled={pending} onClick={submit}>
              Resubmit
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}
