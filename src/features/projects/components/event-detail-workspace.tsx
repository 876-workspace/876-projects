'use client'

import type { AttendeeResponse, ProjectEvent } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'

import { Clock, ExternalLink, MapPin } from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import { Card } from '@/design-system/data/card'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { PageBack, PageTitle } from '@/design-system/layout/page'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import { ActionButton } from '@/design-system/primitives/action-button'
import { buttonVariants } from '@/design-system/primitives/button'
import { describeRecurrence } from '@/features/projects/event-input'
import { eventsClient } from '@/lib/client/events'
import { personLabel } from '@/lib/people/display'
import { cn } from '@/lib/utils'
import { LinkedRecordChips } from './calendar-event-popover'
import { EventActions } from './event-actions'
import { EventAttendeesPanel } from './event-attendees-panel'
import {
  eventKindLabel,
  eventKindTone,
  formatEventSchedule,
  initialsOf,
  relativeStartLabel,
  summarizeAttendees,
  type EventLinkedRecord,
} from './event-summary-helpers'

type DetailTab = 'details' | 'notes' | 'attendees' | 'reminders'

const RSVP_ACTIONS: readonly {
  response: AttendeeResponse
  label: string
}[] = [
  { response: 'accepted', label: 'Accept' },
  { response: 'tentative', label: 'Tentative' },
  { response: 'declined', label: 'Decline' },
]

const linkClass =
  'text-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--console-focus) rounded-xs'

/**
 * Event detail workspace modelled after f03.png strictly on Console tokens.
 * Tabs cover only real sections already stored by Projects (Details, Notes when
 * a description exists, Attendees, Reminders) — never an invented AI summary.
 */
export function EventDetailWorkspace({
  event,
  linkedRecords,
  memberNames,
  currentUserId,
  nowSeconds,
  projectName,
  goalName,
  issueIdentifier,
  remindersSlot,
}: {
  event: ProjectEvent
  linkedRecords: readonly EventLinkedRecord[]
  memberNames: Readonly<Record<string, string>>
  currentUserId: string
  nowSeconds: number
  projectName: string
  goalName: string | null
  issueIdentifier: string | null
  remindersSlot: ReactNode
}) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<DetailTab>('details')
  const [rsvpPending, setRsvpPending] = useState(false)
  const [rsvpError, setRsvpError] = useState<string | null>(null)
  const [localResponse, setLocalResponse] = useState<AttendeeResponse | null>(
    null
  )

  const tone = eventKindTone(event.kind)
  const schedule = formatEventSchedule(event)
  const timingPill = relativeStartLabel(event, nowSeconds)
  const recurrence = describeRecurrence(event.recurrence)
  const hasNotes = Boolean(event.description?.trim())

  const resolvedAttendees = event.attendees.map((attendee) =>
    attendee.userId === currentUserId && localResponse
      ? { ...attendee, response: localResponse }
      : attendee
  )
  const viewerAttendee = resolvedAttendees.find(
    (attendee) => attendee.userId === currentUserId
  )
  const attendeeSummary = summarizeAttendees(resolvedAttendees)

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'details', label: 'Details' },
    ...(hasNotes ? [{ id: 'notes' as const, label: 'Notes' }] : []),
    {
      id: 'attendees',
      label:
        resolvedAttendees.length > 0
          ? `Attendees (${resolvedAttendees.length})`
          : 'Attendees',
    },
    { id: 'reminders', label: 'Reminders' },
  ]
  const currentTab: DetailTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : 'details'

  async function respondFooter(response: AttendeeResponse) {
    if (!viewerAttendee || rsvpPending) return
    setRsvpPending(true)
    setRsvpError(null)
    const result = await eventsClient.respondAttendee(
      event.id,
      currentUserId,
      response
    )
    setRsvpPending(false)
    if (result.error) {
      setRsvpError(result.error.message)
      return
    }
    setLocalResponse(response)
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <PageBack href="/calendar" label="Calendar" />
        <nav
          aria-label="Breadcrumb"
          className="text-caption text-fg-muted hidden items-center gap-1.5 md:flex"
        >
          <Link href="/calendar" className="hover:text-fg">
            Calendar
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-fg">{eventKindLabel(event.kind)}</span>
        </nav>
      </div>

      <Card
        data-testid="event-detail-card"
        data-tone={tone}
        className="gap-0 overflow-hidden border-t-2 border-t-[var(--tone)] py-0"
      >
        {/* Header section */}
        <div className="p-card space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="pill" tone={tone}>
                {eventKindLabel(event.kind)}
              </Badge>
              {timingPill ? (
                <span className="text-caption text-fg-muted tabular-nums">
                  {timingPill}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {event.meetingUrl ? (
                <a
                  href={event.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'default', size: 'sm' })}
                >
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  Join
                </a>
              ) : null}
              <EventActions eventId={event.id} />
            </div>
          </div>

          <div className="space-y-1.5">
            <PageTitle>{event.title}</PageTitle>
            <div className="text-small text-fg-muted flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock aria-hidden="true" className="size-4 shrink-0" />
                {schedule}
              </span>
              {event.location ? (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  {event.location}
                </span>
              ) : null}
            </div>
          </div>

          {resolvedAttendees.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <AvatarGroup>
                {resolvedAttendees.slice(0, 5).map((attendee) => {
                  const name = personLabel(
                    memberNames,
                    attendee.userId,
                    'Unknown'
                  )
                  return (
                    <Avatar key={attendee.id} size="sm">
                      <AvatarFallback>{initialsOf(name)}</AvatarFallback>
                    </Avatar>
                  )
                })}
                {resolvedAttendees.length > 5 ? (
                  <AvatarGroupCount>
                    +{resolvedAttendees.length - 5}
                  </AvatarGroupCount>
                ) : null}
              </AvatarGroup>
              <span className="text-small text-fg-muted">
                {attendeeSummary.summary}
              </span>
            </div>
          ) : null}

          <div className="pt-1">
            <LinkedRecordChips records={linkedRecords} />
          </div>
        </div>

        {/* Section tabs */}
        <div
          role="tablist"
          aria-label="Event sections"
          className="border-divider flex items-center gap-1 overflow-x-auto border-y px-4"
        >
          {tabs.map((tab) => {
            const selected = currentTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'text-small relative -mb-px shrink-0 cursor-pointer border-b-2 px-3 py-2.5 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                  selected
                    ? 'border-accent-solid text-fg'
                    : 'text-fg-muted hover:text-fg border-transparent'
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Active tab content */}
        <div role="tabpanel" className="p-card min-w-0">
          {currentTab === 'details' ? (
            <div className="space-y-4">
              {hasNotes && event.description ? (
                <div className="border-divider bg-raised rounded-panel border p-3.5">
                  <p className="text-small text-fg max-w-3xl leading-relaxed whitespace-pre-wrap">
                    {event.description}
                  </p>
                </div>
              ) : null}

              <FactList>
                <FactRow
                  label="Project"
                  value={
                    <Link
                      href={`/projects/${encodeURIComponent(event.projectId)}`}
                      className={linkClass}
                    >
                      {projectName}
                    </Link>
                  }
                />
                {event.goalId && goalName ? (
                  <FactRow
                    label="Goal"
                    value={
                      <Link
                        href={`/goals/${encodeURIComponent(event.goalId)}`}
                        className={linkClass}
                      >
                        {goalName}
                      </Link>
                    }
                  />
                ) : null}
                {event.issueId && issueIdentifier ? (
                  <FactRow
                    label="Work item"
                    value={
                      <Link
                        href={`/issues/${encodeURIComponent(issueIdentifier)}`}
                        className={linkClass}
                      >
                        {issueIdentifier}
                      </Link>
                    }
                  />
                ) : null}
                {event.location ? (
                  <FactRow label="Location" value={event.location} />
                ) : null}
                {event.meetingUrl ? (
                  <FactRow
                    label="Meeting link"
                    value={
                      <a
                        href={event.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${linkClass} text-accent-fg break-all`}
                      >
                        Join meeting
                      </a>
                    }
                  />
                ) : null}
                {recurrence ? (
                  <FactRow label="Repeats" value={recurrence} />
                ) : null}
              </FactList>
            </div>
          ) : null}

          {currentTab === 'notes' && event.description ? (
            <p className="text-body text-fg max-w-3xl leading-relaxed whitespace-pre-wrap">
              {event.description}
            </p>
          ) : null}

          {currentTab === 'attendees' ? (
            <EventAttendeesPanel
              framed={false}
              eventId={event.id}
              attendees={resolvedAttendees}
              currentUserId={currentUserId}
              memberNames={memberNames}
            />
          ) : null}

          {currentTab === 'reminders' ? remindersSlot : null}
        </div>

        {/* Footer RSVP row when the viewer is an attendee */}
        {viewerAttendee ? (
          <div
            data-testid="event-rsvp-bar"
            className="border-divider bg-raised px-card flex flex-col gap-2 border-t py-3"
          >
            {rsvpError ? (
              <Callout
                tone="negative"
                role="alert"
                label="The response was not saved"
              >
                {rsvpError}
              </Callout>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-small text-fg-muted font-medium">
                Going?
              </span>
              <div className="flex items-center gap-1.5">
                {RSVP_ACTIONS.map((action) => {
                  const active = viewerAttendee.response === action.response
                  return (
                    <ActionButton
                      key={action.response}
                      type="button"
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      busy={rsvpPending}
                      disabled={active}
                      onClick={() => void respondFooter(action.response)}
                    >
                      {action.label}
                    </ActionButton>
                  )
                })}
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  )
}
