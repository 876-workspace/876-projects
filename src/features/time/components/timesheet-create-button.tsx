'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { timeClient } from '@/lib/client/time'

import type { TimePeriod } from '@/types/time'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

/**
 * Gathers the viewer's unsubmitted entries in the shown period into a sheet.
 *
 * Which entries are attachable is the service's decision; this only names the
 * period and renders whatever refusal comes back.
 */
export function TimesheetCreateButton({ period }: { period: TimePeriod }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function create() {
    if (pending) return

    setPending(true)
    setError(null)
    const result = await timeClient.createTimesheet({
      periodStart: period.from,
      periodEnd: period.to,
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/timesheet-create-failed',
          message: 'The timesheet could not be created.',
        }
      )
      return
    }

    router.refresh()
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The timesheet was not created"
        >
          {error.message}
        </Callout>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={create}
      >
        {pending ? 'Creating…' : 'Create timesheet'}
      </Button>
    </div>
  )
}
