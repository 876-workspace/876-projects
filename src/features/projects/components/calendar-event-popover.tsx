'use client'

import type {
  AttendeeResponse,
  CalendarEntry,
  ProjectEvent,
  Reminder,
} from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  DEFAULT_CALENDAR_PREFERENCES,
  type CalendarPreferences,
} from '@876/projects/preferences'
import {
  calendarClockText,
  calendarDateText,
  calendarWallSeconds,
  occurrenceForDisplay,
} from '@/features/projects/calendar-presentation'

import {
  Bell,
  ClipboardList,
  Clock,
  ExternalLink,
  Flag,
  Folder,
  MapPin,
  Pencil,
} from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { PopoverContent } from '@/design-system/overlays/popover'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
} from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import { ActionButton } from '@/design-system/primitives/action-button'
import { buttonVariants } from '@/design-system/primitives/button'
import {
  CALENDAR_KIND_TONES,
  calendarEntryHref,
} from '@/features/projects/calendar-entries'
import { describeRecurrence } from '@/features/projects/event-input'
import { formatReminderTiming } from '@/features/projects/reminder-timing'
import { eventsClient } from '@/lib/client/events'
import { personLabel } from '@/lib/people/display'
import { cn } from '@/lib/utils'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  buildEventLinkedRecords,
  eventKindLabel,
  eventKindTone,
  formatEventSchedule,
  initialsOf,
  relativeStartLabel,
  summarizeAttendees,
  type EventLinkedRecord,
} from './event-summary-helpers'

type PopoverTab = 'details' | 'notes' | 'attendees' | 'reminders'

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

const RSVP_ACTIONS: readonly {
  response: AttendeeResponse
  label: string
}[] = [
  { response: 'accepted', label: 'Accept' },
  { response: 'tentative', label: 'Tentative' },
  { response: 'declined', label: 'Decline' },
]

function LinkedRecordIcon({ kind }: { kind: EventLinkedRecord['kind'] }) {
  switch (kind) {
    case 'project':
      return <Folder aria-hidden="true" className="text-fg-muted size-3.5" />
    case 'goal':
      return <Flag aria-hidden="true" className="text-fg-muted size-3.5" />
    case 'work-item':
      return (
        <ClipboardList aria-hidden="true" className="text-fg-muted size-3.5" />
      )
  }
}

export function LinkedRecordChips({
  records,
}: {
  records: readonly EventLinkedRecord[]
}) {
  if (records.length === 0) return null
  return (
    <div
      aria-label="Linked records"
      className="flex flex-wrap items-center gap-1.5"
    >
      {records.map((record) => (
        <Link
          key={`${record.kind}:${record.href}`}
          href={record.href}
          data-testid="event-linked-chip"
          className="border-line bg-filled text-fg hover:bg-filled-hover text-caption rounded-control inline-flex max-w-full items-center gap-1.5 border px-2.5 py-1 font-medium transition-colors"
        >
          <LinkedRecordIcon kind={record.kind} />
          <span className="truncate">{record.label}</span>
        </Link>
      ))}
    </div>
  )
}

function formatPersonalSchedule(
  occurrence: ReturnType<typeof occurrenceForDisplay>,
  settings: CalendarPreferences
) {
  const describe = (instant: number) => {
    const wall = occurrence.allDay
      ? instant
      : calendarWallSeconds(instant, settings.timeZone)
    const date = calendarDateText(wall, settings, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    return occurrence.allDay
      ? date
      : `${date} · ${calendarClockText(wall, settings)}`
  }
  const range =
    occurrence.endsAt != null && occurrence.endsAt > occurrence.startsAt
      ? `${describe(occurrence.startsAt)} – ${describe(occurrence.endsAt)}`
      : describe(occurrence.startsAt)
  return occurrence.allDay ? range : `${range} (${settings.timeZone})`
}

/**
 * Rich event popover modelled after f03.png on Console tokens.
 * Shows only real fields stored on `ProjectEvent` (no invented AI summary).
 */
export function CalendarEventPopoverContent({
  entry,
  event,
  reminders = [],
  projectNames,
  goalNames,
  issueLabels,
  memberNames,
  currentUserId,
  nowSeconds,
  settings,
}: {
  entry: CalendarEntry
  event: ProjectEvent | null
  reminders?: readonly Reminder[]
  projectNames: Readonly<Record<string, string>>
  goalNames: Readonly<Record<string, string>>
  issueLabels: Readonly<Record<string, string>>
  memberNames: Readonly<Record<string, string>>
  currentUserId: string
  nowSeconds: number
  settings?: CalendarPreferences
}) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<PopoverTab>('details')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [localResponse, setLocalResponse] = useState<AttendeeResponse | null>(
    null
  )

  const tone = event
    ? eventKindTone(event.kind)
    : CALENDAR_KIND_TONES[entry.kind]
  const detailHref = calendarEntryHref(entry)
  const editHref = `/calendar/events/${encodeURIComponent(entry.id)}/edit`

  const attendees = event?.attendees ?? []
  const resolvedAttendees = attendees.map((attendee) =>
    attendee.userId === currentUserId && localResponse
      ? { ...attendee, response: localResponse }
      : attendee
  )
  const viewerAttendee = resolvedAttendees.find(
    (attendee) => attendee.userId === currentUserId
  )
  const attendeeSummary = summarizeAttendees(resolvedAttendees)
  // A recurring block describes this occurrence, not the event series' original start.
  const occurrence = occurrenceForDisplay(entry)
  const customized =
    settings &&
    (settings.locale !== DEFAULT_CALENDAR_PREFERENCES.locale ||
      settings.dateStyle !== 'default' ||
      settings.hourCycle !== '24' ||
      settings.timeZone !== 'UTC')
  const schedule = customized
    ? formatPersonalSchedule(occurrence, settings)
    : formatEventSchedule(occurrence)
  const timingPill = relativeStartLabel(occurrence, nowSeconds)
  const recurrence = event ? describeRecurrence(event.recurrence) : null
  const linkedRecords = buildEventLinkedRecords({
    projectId: event?.projectId ?? entry.projectId,
    projectName: projectNames[event?.projectId ?? entry.projectId],
    goalId: event?.goalId,
    goalName: event?.goalId ? goalNames[event.goalId] : undefined,
    issueId: event?.issueId,
    issueIdentifier: event?.issueId ? issueLabels[event.issueId] : undefined,
  })

  const hasNotes = Boolean(event?.description?.trim())
  const tabs: { id: PopoverTab; label: string }[] = [
    { id: 'details', label: 'Details' },
    ...(hasNotes ? [{ id: 'notes' as const, label: 'Notes' }] : []),
    {
      id: 'attendees',
      label:
        resolvedAttendees.length > 0
          ? `Attendees (${resolvedAttendees.length})`
          : 'Attendees',
    },
    {
      id: 'reminders',
      label:
        reminders.length > 0 ? `Reminders (${reminders.length})` : 'Reminders',
    },
  ]

  const currentTab: PopoverTab = tabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'details'

  async function respond(response: AttendeeResponse) {
    if (!event || !viewerAttendee || pending) return
    setPending(true)
    setError(null)
    const result = await eventsClient.respondAttendee(
      event.id,
      currentUserId,
      response
    )
    setPending(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setLocalResponse(response)
    router.refresh()
  }

  return (
    <PopoverContent
      data-testid="calendar-event-popover"
      align="start"
      side="right"
      sideOffset={8}
      className="w-[min(23rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0"
    >
      {/* Top toned edge & header */}
      <div
        data-tone={tone}
        className="border-t-2 border-t-[var(--tone)] px-4 pt-3.5 pb-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="pill" tone={tone}>
              {eventKindLabel(event?.kind ?? entry.kind)}
            </Badge>
            {timingPill ? (
              <span className="text-caption text-fg-muted tabular-nums">
                {timingPill}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <Link
              href={editHref}
              aria-label="Edit event"
              className={buttonVariants({ variant: 'ghost', size: 'icon-xs' })}
            >
              <Pencil aria-hidden="true" />
            </Link>
            <Link
              href={detailHref}
              aria-label="Open event page"
              className={buttonVariants({ variant: 'ghost', size: 'icon-xs' })}
            >
              <ExternalLink aria-hidden="true" />
            </Link>
          </div>
        </div>

        <h3 className="text-heading text-fg mt-2 leading-snug font-medium">
          {event?.title ?? entry.title}
        </h3>

        <p className="text-caption text-fg-muted mt-1 flex items-center gap-1.5 tabular-nums">
          <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          <span>{schedule}</span>
        </p>

        {resolvedAttendees.length > 0 || event?.meetingUrl ? (
          <div className="mt-3 flex items-center justify-between gap-2">
            {resolvedAttendees.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <AvatarGroup>
                  {resolvedAttendees.slice(0, 4).map((attendee) => {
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
                  {resolvedAttendees.length > 4 ? (
                    <AvatarGroupCount>
                      +{resolvedAttendees.length - 4}
                    </AvatarGroupCount>
                  ) : null}
                </AvatarGroup>
                <span className="text-caption text-fg-muted truncate">
                  {attendeeSummary.summary}
                </span>
              </div>
            ) : (
              <span />
            )}

            {event?.meetingUrl ? (
              <a
                href={event.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <ExternalLink aria-hidden="true" className="size-3.5" />
                Join
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Tabs for existing sections */}
      <div
        role="tablist"
        aria-label="Event sections"
        className="border-divider flex items-center gap-1 border-y px-3"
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
                'text-caption relative -mb-px cursor-pointer border-b-2 px-2 py-2 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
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

      {/* Tab panel content */}
      <div className="max-h-64 space-y-3 overflow-y-auto px-4 py-3">
        {error ? (
          <Callout tone="negative" role="alert" label="Response not saved">
            {error}
          </Callout>
        ) : null}

        {currentTab === 'details' ? (
          <div className="space-y-3">
            {event && (event.location || recurrence || event.meetingUrl) ? (
              <FactList>
                {event.location ? (
                  <FactRow
                    label="Location"
                    value={
                      <span className="inline-flex items-center gap-1">
                        <MapPin
                          aria-hidden="true"
                          className="text-fg-muted size-3.5 shrink-0"
                        />
                        {event.location}
                      </span>
                    }
                  />
                ) : null}
                {recurrence ? (
                  <FactRow label="Repeats" value={recurrence} />
                ) : null}
                {event.meetingUrl ? (
                  <FactRow
                    label="Meeting"
                    value={
                      <a
                        href={event.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent-fg hover:underline"
                      >
                        Join link
                      </a>
                    }
                  />
                ) : null}
              </FactList>
            ) : !hasNotes ? (
              <p className="text-caption text-fg-muted">
                No extra location or schedule details.
              </p>
            ) : null}

            {hasNotes && event?.description ? (
              <p className="border-divider bg-panel text-caption text-fg-body rounded-control line-clamp-3 border px-3 py-2 leading-relaxed whitespace-pre-wrap">
                {event.description}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-caption text-fg-muted font-medium">
                Linked records
              </p>
              <LinkedRecordChips records={linkedRecords} />
            </div>
          </div>
        ) : null}

        {currentTab === 'notes' && event?.description ? (
          <p className="text-small text-fg leading-relaxed whitespace-pre-wrap">
            {event.description}
          </p>
        ) : null}

        {currentTab === 'attendees' ? (
          resolvedAttendees.length === 0 ? (
            <p className="text-caption text-fg-muted">Nobody invited yet.</p>
          ) : (
            <ul
              aria-label="Event attendees"
              className="divide-divider divide-y"
            >
              {resolvedAttendees.map((attendee) => {
                const name = personLabel(
                  memberNames,
                  attendee.userId,
                  'Unknown'
                )
                return (
                  <li
                    key={attendee.id}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Avatar size="sm">
                        <AvatarFallback>{initialsOf(name)}</AvatarFallback>
                      </Avatar>
                      <span className="text-small text-fg truncate">
                        {name}
                      </span>
                    </span>
                    <Badge
                      variant="dot"
                      tone={RESPONSE_TONES[attendee.response] ?? 'neutral'}
                    >
                      {RESPONSE_LABELS[attendee.response] ?? attendee.response}
                    </Badge>
                  </li>
                )
              })}
            </ul>
          )
        ) : null}

        {currentTab === 'reminders' ? (
          reminders.length === 0 ? (
            <div className="space-y-2">
              <p className="text-caption text-fg-muted">No reminders set.</p>
              <Link
                href={detailHref}
                className="text-caption text-accent-fg inline-flex items-center gap-1 font-medium hover:underline"
              >
                <Bell aria-hidden="true" className="size-3.5" />
                Manage reminders on event page
              </Link>
            </div>
          ) : (
            <ul
              aria-label="Event reminders"
              className="divide-divider divide-y"
            >
              {reminders.map((reminder) => (
                <li
                  key={reminder.id}
                  className="text-small text-fg py-2 first:pt-0 last:pb-0"
                >
                  {formatReminderTiming(reminder, 'the start')}
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>

      {/* Footer RSVP row or open link */}
      <div className="border-divider bg-panel flex items-center justify-between gap-2 border-t px-4 py-2.5">
        {viewerAttendee ? (
          <>
            <span className="text-caption text-fg-muted font-medium">
              Going?
            </span>
            <div className="flex items-center gap-1">
              {RSVP_ACTIONS.map((action) => {
                const active = viewerAttendee.response === action.response
                return (
                  <ActionButton
                    key={action.response}
                    type="button"
                    size="xs"
                    variant={active ? 'default' : 'outline'}
                    busy={pending}
                    disabled={active}
                    onClick={() => void respond(action.response)}
                  >
                    {action.label}
                  </ActionButton>
                )
              })}
            </div>
          </>
        ) : (
          <>
            <Link
              href={detailHref}
              className="text-caption text-accent-fg font-medium hover:underline"
            >
              View event details
            </Link>
            <Link
              href={editHref}
              className={buttonVariants({ variant: 'outline', size: 'xs' })}
            >
              Edit
            </Link>
          </>
        )}
      </div>
    </PopoverContent>
  )
}
