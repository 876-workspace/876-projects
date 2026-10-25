'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { timeClient } from '@/lib/client/time'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import type { TimePeriod } from '@/types/time'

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
        <ProjectsNotice
          title="The timesheet was not created"
          description={error.message}
        />
      ) : null}
      <ProjectsButton
        type="button"
        size="sm"
        disabled={pending}
        onClick={create}
      >
        {pending ? 'Creating…' : 'Create for period'}
      </ProjectsButton>
    </div>
  )
}
