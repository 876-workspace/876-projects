'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { eventsClient } from '@/lib/client/events'
import { Callout } from '@/design-system/data/callout'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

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
        <Callout tone="negative" role="alert" label="The event was not deleted">
          {error.message}
        </Callout>
      ) : null}
      <div className="flex gap-1.5">
        <Link
          href={`/calendar/events/${encodeURIComponent(eventId)}/edit`}
          className={buttonVariants({ variant: 'secondary' })}
        >
          Edit
        </Link>
        <Button
          type="button"
          variant="secondary"
          onClick={remove}
          disabled={pending}
        >
          Delete
        </Button>
      </div>
    </div>
  )
}
