'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { eventsClient } from '@/lib/client/events'

export function EventActions({ eventId }: { eventId: string }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function remove() {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await eventsClient.delete(eventId)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    router.push('/calendar')
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <ProjectsNotice
          title="The event was not deleted"
          description={error.message}
        />
      ) : null}
      <div className="flex gap-1.5">
        <ProjectsButton
          variant="secondary"
          href={`/calendar/events/${encodeURIComponent(eventId)}/edit`}
        >
          Edit
        </ProjectsButton>
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={remove}
          disabled={pending}
        >
          Delete
        </ProjectsButton>
      </div>
    </div>
  )
}
