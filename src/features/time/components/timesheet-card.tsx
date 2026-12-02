'use client'

import type { Timesheet } from '@876/projects/shared/time/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { ClientResult } from '@/types/client'
import { timeClient } from '@/lib/client/time'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'

import { toApprovalStatus } from './time-entry-rows.js'
import type { TimesheetSummaryEntry } from './time-summary-rows.js'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'

type Props = {
  timesheet: Timesheet
  entries: readonly TimesheetSummaryEntry[]
  isOwner: boolean
  canApprove: boolean
  submittedBy?: string | null
  decidedBy?: string | null
}

function statusTone(status: string): StatusTone {
  if (status === 'approved') return 'positive'
  if (status === 'rejected') return 'negative'
  if (status === 'submitted') return 'info'
  return 'neutral'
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
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const status = toApprovalStatus(timesheet.status)
  const locked = status === 'approved' || status === 'submitted'
  const totalMinutes = entries.reduce(
    (sum, entry) => sum + entry.durationMinutes,
    0
  )

  async function run(
    action: () => Promise<ClientResult<unknown>>,
    fallback: string
  ) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await action()
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/timesheet-update-failed',
          message: fallback,
        }
      )
      return
    }
    setRejecting(false)
    setReason('')
    router.refresh()
  }

  function submit() {
    return run(
      () => timeClient.submitTimesheet(timesheet.id),
      'The timesheet could not be submitted.'
    )
  }

  const canSubmit = status === 'draft' && isOwner
  const canRecall = status === 'submitted' && isOwner
  const canDecide = status === 'submitted' && canApprove && !isOwner

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-3">
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="The timesheet was not updated"
            >
              {error.message}
            </Callout>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-fg text-small font-medium tabular-nums">
                {timesheet.periodStart} – {timesheet.periodEnd}
              </p>
              <p className="text-fg-muted text-caption">
                {entries.length} {entries.length === 1 ? 'entry' : 'entries'} ·{' '}
                {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
                {submittedBy ? ` · by ${submittedBy}` : ''}
                {decidedBy ? ` · decided by ${decidedBy}` : ''}
              </p>
            </div>
            <span className="flex items-center gap-2">
              <Badge variant="dot" tone={statusTone(status)}>
                <span className="capitalize">{status}</span>
              </Badge>
              {locked ? (
                <span className="text-fg-muted text-caption">Locked</span>
              ) : null}
            </span>
          </div>
          <ul className="divide-line text-small divide-y">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="text-fg flex items-center justify-between gap-3 py-2"
              >
                <span className="min-w-0 truncate">{entry.projectName}</span>
                <span className="tabular-nums">
                  {Math.floor(entry.durationMinutes / 60)}h{' '}
                  {entry.durationMinutes % 60}m
                </span>
              </li>
            ))}
          </ul>
          {rejecting && canDecide ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Rejection reason"
                placeholder="Reason for rejection"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="w-64"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRejecting(false)
                  setReason('')
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={reason.trim().length === 0 || pending}
                onClick={() =>
                  run(
                    () =>
                      timeClient.rejectTimesheet(timesheet.id, reason.trim()),
                    'The timesheet could not be rejected.'
                  )
                }
                className="bg-bad hover:bg-bad/90"
              >
                Reject
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {canSubmit ? (
                <Button size="sm" disabled={pending} onClick={submit}>
                  Submit
                </Button>
              ) : null}
              {canRecall ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => timeClient.recallTimesheet(timesheet.id),
                      'The timesheet could not be recalled.'
                    )
                  }
                >
                  Recall
                </Button>
              ) : null}
              {canDecide ? (
                <>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => timeClient.approveTimesheet(timesheet.id),
                        'The timesheet could not be approved.'
                      )
                    }
                  >
                    Approve & lock
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() => setRejecting(true)}
                  >
                    Reject
                  </Button>
                </>
              ) : null}
              {status === 'rejected' && isOwner ? (
                <Button size="sm" disabled={pending} onClick={submit}>
                  Resubmit
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
