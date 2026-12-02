import type { EventAttendee, ProjectEvent } from '@876/projects/contracts'
import {
  formatDate,
  formatDateTime,
} from '@876/projects/shared/core/lib/timestamps'

import type { ToneName } from '@/design-system/primitives/tone'
import { calendarTimeUtc } from '@/features/projects/calendar-range'

const FULL_DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

export type EventLinkedRecord = {
  kind: 'project' | 'goal' | 'work-item'
  label: string
  href: string
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

export function eventKindTone(kind: string): ToneName {
  return kind === 'meeting' ? 'positive' : 'info'
}

export function eventKindLabel(kind: string): string {
  return kind === 'meeting' ? 'Meeting' : 'Event'
}

export function formatEventSchedule(
  event: Pick<ProjectEvent, 'startsAt' | 'endsAt' | 'allDay'>
): string {
  const day = FULL_DAY.format(event.startsAt * 1000)
  if (event.allDay) {
    if (
      event.endsAt === null ||
      formatDate(event.startsAt) === formatDate(event.endsAt)
    ) {
      return `${day} · All day`
    }
    return `${formatDate(event.startsAt)} → ${formatDate(event.endsAt)} · All day`
  }

  const startTime = calendarTimeUtc(event.startsAt)
  if (event.endsAt === null || event.endsAt <= event.startsAt) {
    return `${day} · ${startTime} UTC`
  }
  if (formatDate(event.startsAt) === formatDate(event.endsAt)) {
    return `${day} · ${startTime} – ${calendarTimeUtc(event.endsAt)} UTC`
  }
  return `${formatDateTime(event.startsAt)} → ${formatDateTime(event.endsAt)}`
}

export function relativeStartLabel(
  event: Pick<ProjectEvent, 'startsAt' | 'endsAt' | 'allDay'>,
  nowSeconds: number
): string | null {
  if (event.allDay) return 'All day'
  if (
    event.startsAt <= nowSeconds &&
    event.endsAt !== null &&
    event.endsAt > nowSeconds
  ) {
    return 'Now'
  }
  const diff = event.startsAt - nowSeconds
  if (diff > 0 && diff <= 86_400) {
    const minutes = Math.max(1, Math.round(diff / 60))
    if (minutes < 60) return `In ${minutes}m`
    const hours = Math.round(minutes / 60)
    return `In ${hours}h`
  }
  return null
}

export function summarizeAttendees(attendees: readonly EventAttendee[]): {
  total: number
  accepted: number
  tentative: number
  declined: number
  summary: string
} {
  let accepted = 0
  let tentative = 0
  let declined = 0
  for (const attendee of attendees) {
    if (attendee.response === 'accepted') accepted += 1
    else if (attendee.response === 'tentative') tentative += 1
    else if (attendee.response === 'declined') declined += 1
  }
  const total = attendees.length
  if (total === 0) {
    return { total, accepted, tentative, declined, summary: 'No attendees' }
  }
  const guestWord = total === 1 ? 'attendee' : 'attendees'
  const parts = [`${total} ${guestWord}`]
  if (accepted > 0) parts.push(`${accepted} accepted`)
  else if (tentative > 0) parts.push(`${tentative} tentative`)
  return { total, accepted, tentative, declined, summary: parts.join(', ') }
}

export function buildEventLinkedRecords(input: {
  projectId: string
  projectName?: string | null
  goalId?: string | null
  goalName?: string | null
  issueId?: string | null
  issueIdentifier?: string | null
}): EventLinkedRecord[] {
  const records: EventLinkedRecord[] = [
    {
      kind: 'project',
      label: input.projectName?.trim() || input.projectId,
      href: `/projects/${encodeURIComponent(input.projectId)}`,
    },
  ]
  if (input.goalId) {
    records.push({
      kind: 'goal',
      label: input.goalName?.trim() || 'Goal',
      href: `/goals/${encodeURIComponent(input.goalId)}`,
    })
  }
  if (input.issueId) {
    const ref = input.issueIdentifier?.trim() || input.issueId
    records.push({
      kind: 'work-item',
      label: input.issueIdentifier?.trim() || 'Work item',
      href: `/issues/${encodeURIComponent(ref)}`,
    })
  }
  return records
}
