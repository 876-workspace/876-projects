'use client'

import type { Timesheet } from '@876/projects/shared/time/index'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Callout } from '@/design-system/data/callout'
import { Badge } from '@/design-system/primitives/badge'
import { ActionButton } from '@/design-system/primitives/action-button'
import { timeStatus } from '@/features/lists/time-status'
import { timeClient } from '@/lib/client/time'

const ACTIONS = {
  draft: { label: 'Submit', run: timeClient.submitTimesheet },
  submitted: { label: 'Recall', run: timeClient.recallTimesheet },
  rejected: { label: 'Resubmit', run: timeClient.submitTimesheet },
} as const

/** One of a person's own timesheets, with the step they can take on it. */
export function TimesheetCard({
  timesheet: { id, status, rejectionReason },
  period,
  href,
  canEdit,
}: {
  timesheet: Pick<Timesheet, 'id' | 'status' | 'rejectionReason'>
  /** The week it covers, in words. */
  period: string
  /** The time in it, unless that is what the page shows. */
  href?: string
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const action =
    canEdit && status in ACTIONS
      ? ACTIONS[status as keyof typeof ACTIONS]
      : null
  const { label, tone } = timeStatus(status)

  async function act(
    run: (id: string) => Promise<{
      error: { message: string } | null
    }>
  ) {
    setPending(true)
    setError(null)
    const result = await run(id)
    setPending(false)
    if (result.error) setError(result.error.message)
    else router.refresh()
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The timesheet was not updated"
        >
          {error}
        </Callout>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-small min-w-0">
          {href ? (
            <Link href={href} className="font-medium hover:underline">
              Timesheet for {period}
            </Link>
          ) : (
            <span className="font-medium">Timesheet for {period}</span>
          )}
          {status === 'rejected' && rejectionReason ? (
            <span className="text-fg-muted"> · {rejectionReason}</span>
          ) : null}
        </span>
        <Badge tone={tone}>{label}</Badge>
        {action ? (
          <ActionButton
            size="sm"
            variant={status === 'submitted' ? 'outline' : 'default'}
            className="ml-auto"
            busy={pending}
            onClick={() => void act(action.run)}
          >
            {action.label}
          </ActionButton>
        ) : null}
      </div>
    </div>
  )
}
