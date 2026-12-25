'use client'

import type { AttendeeResponse, EventAttendee } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Avatar, AvatarFallback } from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import { eventsClient } from '@/lib/client/events'
import { personLabel } from '@/lib/people/display'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { initialsOf } from './event-summary-helpers'

const RESPONSE_LABELS: Record<string, string> = {
  invited: 'Invited',
  accepted: 'Accepted',
  declined: 'Declined',
  tentative: 'Tentative',
}

const RESPONSE_TONES: Record<string, StatusTone> = {
  invited: 'neutral',
  accepted: 'positive',
  declined: 'negative',
  tentative: 'warning',
}

const RESPONSE_ACTIONS: readonly {
  response: AttendeeResponse
  label: string
}[] = [
  { response: 'accepted', label: 'Accept' },
  { response: 'tentative', label: 'Tentative' },
  { response: 'declined', label: 'Decline' },
]

type Props = {
  eventId: string
  attendees: readonly EventAttendee[]
  currentUserId: string
  memberNames: Readonly<Record<string, string>>
  /** When false, renders flat content inside an outer card/tab without nesting a second Card. */
  framed?: boolean
}

/** Attendees and their answers; the viewer answers for themselves here. */
export function EventAttendeesPanel({
  eventId,
  attendees,
  currentUserId,
  memberNames,
  framed = true,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  function nameOf(userId: string) {
    return personLabel(memberNames, userId, 'Unknown')
  }

  async function respond(userId: string, response: AttendeeResponse) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await eventsClient.respondAttendee(eventId, userId, response)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    router.refresh()
  }

  const body = (
    <>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The response was not saved"
        >
          {error.message}
        </Callout>
      ) : null}

      {attendees.length === 0 ? (
        <p className="text-fg-muted text-small">Nobody invited yet.</p>
      ) : (
        <ul aria-label="Attendees" className="divide-divider divide-y">
          {attendees.map((attendee) => {
            const name = nameOf(attendee.userId)
            return (
              <li
                key={attendee.id}
                className="text-small flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <span className="text-fg flex min-w-0 items-center gap-2.5">
                  <Avatar size="sm">
                    <AvatarFallback>{initialsOf(name)}</AvatarFallback>
                  </Avatar>
                  <span className="truncate font-medium">{name}</span>
                  <Badge
                    variant="dot"
                    tone={RESPONSE_TONES[attendee.response] ?? 'neutral'}
                  >
                    {RESPONSE_LABELS[attendee.response] ?? attendee.response}
                  </Badge>
                </span>
                {attendee.userId === currentUserId ? (
                  <span className="flex gap-1.5">
                    {RESPONSE_ACTIONS.map((action) => {
                      const active = attendee.response === action.response
                      return (
                        <ActionButton
                          key={action.response}
                          type="button"
                          variant={active ? 'default' : 'outline'}
                          size="sm"
                          onClick={() =>
                            respond(attendee.userId, action.response)
                          }
                          busy={pending}
                          disabled={active}
                        >
                          {action.label}
                        </ActionButton>
                      )
                    })}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )

  if (!framed) {
    return (
      <section aria-label="Attendees" className="min-w-0 space-y-3">
        {body}
      </section>
    )
  }

  return (
    <section aria-label="Attendees" className="min-w-0">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Attendees
          </CardTitle>
          <CardDescription>{`${attendees.length} invited`}</CardDescription>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    </section>
  )
}
