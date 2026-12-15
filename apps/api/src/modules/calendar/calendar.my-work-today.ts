import type {
  MyWork,
  MyWorkAgendaItem,
  MyWorkAgentState,
  MyWorkSectionKey,
  MyWorkSectionState,
} from '@876/projects/contracts'

import { nullableFromDbUnixSeconds } from '../../platform/timestamps.js'
import type { MyWorkClosedIssueRow } from './calendar.repository.js'
import type {
  SerializedDueReminder,
  SerializedEvent,
} from './calendar.serializers.js'

const DAY_SECONDS = 24 * 60 * 60

/** Offset of `timeZone` from UTC at `at`, in seconds. */
function zoneOffsetSeconds(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at * 1000))
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0)
  const localAsUtc =
    Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second')
    ) / 1000
  return localAsUtc - at
}

/** The unix second of local midnight, `dayOffset` days from the day containing `at`. */
export function startOfLocalDay(
  at: number,
  timeZone: string,
  dayOffset = 0
): number {
  const localMidnight =
    Math.floor((at + zoneOffsetSeconds(at, timeZone)) / DAY_SECONDS) *
      DAY_SECONDS +
    dayOffset * DAY_SECONDS
  // The offset can differ at midnight (daylight saving), so settle it once.
  const guess = localMidnight - zoneOffsetSeconds(at, timeZone)
  return localMidnight - zoneOffsetSeconds(guess, timeZone)
}

/** Falls back to UTC when the stored zone is missing or not an IANA name. */
export function safeTimeZone(value: string | undefined | null): string {
  if (!value) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return value
  } catch {
    return 'UTC'
  }
}

export function sectionStateFor(input: {
  configured: boolean
  failed: boolean
  count: number
}): MyWorkSectionState {
  if (!input.configured) return 'not_configured'
  if (input.failed) return 'unavailable'
  return input.count === 0 ? 'empty' : 'ok'
}

export function emptySectionStates(): MyWork['sectionStates'] {
  const states = {} as MyWork['sectionStates']
  for (const key of [
    'assigned',
    'teamIssues',
    'assignedGoals',
    'created',
    'agentWork',
    'upcomingEvents',
    'dueReminders',
    'needsYou',
    'inProgress',
    'delegated',
    'due',
    'agenda',
    'completedToday',
  ] satisfies MyWorkSectionKey[])
    states[key] = 'empty'
  return states
}

type TodayCategory = MyWork['delegated']['items'][number]['statusCategory']

/** Triage Issues are shown as backlog; the contract has no triage category. */
function todayCategory(category: string): TodayCategory {
  switch (category) {
    case 'unstarted':
    case 'started':
    case 'completed':
    case 'canceled':
      return category
    default:
      return 'backlog'
  }
}

export function toTodayIssue(row: MyWorkClosedIssueRow) {
  return {
    object: 'projects.my-work-issue' as const,
    id: row.id,
    projectId: row.projectId,
    projectKey: row.projectKey,
    identifier: row.identifier,
    title: row.title,
    status: row.workflowState.name,
    statusCategory: todayCategory(row.workflowState.category),
    priority: row.priority,
    dueDate: nullableFromDbUnixSeconds(row.dueDate),
    plannedStartDate: nullableFromDbUnixSeconds(row.plannedStartDate),
    plannedFinishDate: nullableFromDbUnixSeconds(row.plannedFinishDate),
    updatedAt: Number(row.updatedAt),
  }
}

/** What needs a person first. */
const AGENT_STATE_RANK: Record<MyWorkAgentState, number> = {
  'needs-input': 0,
  'needs-approval': 1,
  failed: 2,
  stale: 3,
  'ready-for-review': 4,
  running: 5,
  canceled: 6,
}

export function compareAgentStates(
  a: MyWorkAgentState,
  b: MyWorkAgentState
): number {
  return AGENT_STATE_RANK[a] - AGENT_STATE_RANK[b]
}

/** Events and reminders that start inside `[from, to)`, soonest first. */
export function buildAgenda(
  events: readonly SerializedEvent[],
  reminders: readonly SerializedDueReminder[],
  from: number,
  to: number
): MyWorkAgendaItem[] {
  const items: MyWorkAgendaItem[] = []
  for (const event of events)
    if (event.startsAt < to && (event.endsAt ?? event.startsAt) >= from)
      items.push({
        object: 'projects.my-work-agenda-item',
        kind: 'event',
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        projectId: event.projectId,
        issueId: event.issueId,
      })
  for (const reminder of reminders)
    if (reminder.dueAt >= from && reminder.dueAt < to)
      items.push({
        object: 'projects.my-work-agenda-item',
        kind: 'reminder',
        id: reminder.id,
        title: null,
        startsAt: reminder.dueAt,
        endsAt: null,
        allDay: false,
        projectId: null,
        issueId: reminder.issueId,
      })
  return items.sort(
    (a, b) => a.startsAt - b.startsAt || (a.id < b.id ? -1 : 1)
  )
}
