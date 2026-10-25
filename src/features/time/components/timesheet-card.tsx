'use client'

import type { Timesheet } from '@876/projects/shared/time/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { ClientResult } from '@/types/client'
import { timeClient } from '@/lib/client/time'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { toApprovalStatus } from './time-entry-rows.js'
import type { TimesheetSummaryEntry } from './time-summary-rows.js'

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
    <ProjectsCard>
      <div className="flex flex-col gap-3">
        {error ? (
          <ProjectsNotice
            title="The timesheet was not updated"
            description={error.message}
          />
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
            <StatusDot tone={statusTone(status)}>
              <span className="capitalize">{status}</span>
            </StatusDot>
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
            <ProjectsInput
              aria-label="Rejection reason"
              placeholder="Reason for rejection"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-64"
            />
            <ProjectsButton
              variant="ghost"
              size="sm"
              onClick={() => {
                setRejecting(false)
                setReason('')
              }}
            >
              Cancel
            </ProjectsButton>
            <ProjectsButton
              size="sm"
              disabled={reason.trim().length === 0 || pending}
              onClick={() =>
                run(
                  () => timeClient.rejectTimesheet(timesheet.id, reason.trim()),
                  'The timesheet could not be rejected.'
                )
              }
              className="bg-bad hover:bg-bad/90"
            >
              Reject
            </ProjectsButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {canSubmit ? (
              <ProjectsButton size="sm" disabled={pending} onClick={submit}>
                Submit
              </ProjectsButton>
            ) : null}
            {canRecall ? (
              <ProjectsButton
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
              </ProjectsButton>
            ) : null}
            {canDecide ? (
              <>
                <ProjectsButton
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
                </ProjectsButton>
                <ProjectsButton
                  variant="secondary"
                  size="sm"
                  disabled={pending}
                  onClick={() => setRejecting(true)}
                >
                  Reject
                </ProjectsButton>
              </>
            ) : null}
            {status === 'rejected' && isOwner ? (
              <ProjectsButton size="sm" disabled={pending} onClick={submit}>
                Resubmit
              </ProjectsButton>
            ) : null}
          </div>
        )}
      </div>
    </ProjectsCard>
  )
}
