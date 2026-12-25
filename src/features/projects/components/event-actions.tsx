'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Pencil, Trash } from '@/components/ui/icons'
import { eventsClient } from '@/lib/client/events'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { buttonVariants } from '@/design-system/primitives/button'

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
      <div className="flex items-center gap-1.5">
        <Link
          href={`/calendar/events/${encodeURIComponent(eventId)}/edit`}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <Pencil aria-hidden="true" className="size-3.5" />
          Edit
        </Link>
        <ActionButton
          type="button"
          variant="destructive"
          size="sm"
          onClick={remove}
          busy={pending}
        >
          <Trash aria-hidden="true" className="size-3.5" />
          Delete
        </ActionButton>
      </div>
    </div>
  )
}
