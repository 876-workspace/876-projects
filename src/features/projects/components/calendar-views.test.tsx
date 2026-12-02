import type {
  CalendarEntry,
  ProjectEvent,
  Reminder,
} from '@876/projects/contracts'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DAY_SECONDS } from '@/types/calendar'
import {
  calendarDays,
  resolveCalendarWindow,
} from '@/features/projects/calendar-range'
import { buildEventLinkedRecords } from './event-summary-helpers'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  respondAttendee: vi.fn(),
  deleteEvent: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: mocks.refresh,
    push: mocks.push,
    back: vi.fn(),
  }),
}))

vi.mock('@/lib/client/events', () => ({
  eventsClient: {
    respondAttendee: mocks.respondAttendee,
    delete: mocks.deleteEvent,
    create: vi.fn(),
    update: vi.fn(),
    addAttendee: vi.fn(),
    removeAttendee: vi.fn(),
  },
}))

const { CalendarTimeGrid } = await import('./calendar-time-grid')
const { EventDetailWorkspace } = await import('./event-detail-workspace')

const MONDAY = Date.UTC(2026, 10, 23) / 1000
const TUESDAY = MONDAY + DAY_SECONDS
const NOW = TUESDAY + 13 * 3_600 + 20 * 60

const SAMPLE_EVENT: ProjectEvent = {
  object: 'projects.event',
  id: 'evt_call',
  tenantId: 'org_1',
  projectId: 'prj_1',
  goalId: 'goal_1',
  issueId: 'iss_1',
  kind: 'meeting',
  title: 'Customer call: Zalando',
  description: 'Review rollout milestones and sign-off checklist.',
  startsAt: TUESDAY + 14 * 3_600,
  endsAt: TUESDAY + 15.5 * 3_600,
  allDay: false,
  location: 'Room 4B',
  meetingUrl: 'https://meet.example.com/zalando',
  createdBy: 'usr_1',
  recurrence: null,
  attendees: [
    {
      object: 'projects.event-attendee',
      id: 'att_1',
      eventId: 'evt_call',
      userId: 'usr_me',
      response: 'invited',
      createdAt: 0,
      updatedAt: 0,
    },
    {
      object: 'projects.event-attendee',
      id: 'att_2',
      eventId: 'evt_call',
      userId: 'usr_ada',
      response: 'accepted',
      createdAt: 0,
      updatedAt: 0,
    },
  ],
}

const SAMPLE_REMINDER: Reminder = {
  object: 'projects.reminder',
  id: 'rem_1',
  tenantId: 'org_1',
  issueId: null,
  goalId: null,
  eventId: 'evt_call',
  remindAt: null,
  offsetMinutesBeforeDue: 30,
  recurrence: null,
  channel: 'in_app',
  createdBy: 'usr_me',
  active: true,
  createdAt: 0,
  updatedAt: 0,
}

const MEMBERS = {
  usr_me: 'Jordan Ellis',
  usr_ada: 'Ada Lovelace',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.respondAttendee.mockResolvedValue({
    data: { ...SAMPLE_EVENT.attendees[0], response: 'accepted' },
    error: null,
  })
})

afterEach(() => cleanup())

describe('CalendarTimeGrid', () => {
  it('renders week view with all-day band, toned timed blocks, current-time line, event popover with RSVP, and phone day switcher', async () => {
    const window = resolveCalendarWindow({ view: 'week', from: MONDAY })
    const days = calendarDays(window)

    const entries: CalendarEntry[] = [
      {
        object: 'calendar-entry',
        kind: 'project',
        id: 'prj_1',
        occurrenceStart: MONDAY,
        occurrenceEnd: MONDAY + 4 * DAY_SECONDS,
        allDay: true,
        title: 'Launch week: Checkout v4',
        projectId: 'prj_1',
      },
      {
        object: 'calendar-entry',
        kind: 'meeting',
        id: 'evt_call',
        occurrenceStart: SAMPLE_EVENT.startsAt,
        occurrenceEnd: SAMPLE_EVENT.endsAt,
        allDay: false,
        title: SAMPLE_EVENT.title,
        projectId: 'prj_1',
      },
    ]

    render(
      <CalendarTimeGrid
        view="week"
        days={days}
        entries={entries}
        eventsById={{ [SAMPLE_EVENT.id]: SAMPLE_EVENT }}
        remindersByEventId={{ [SAMPLE_EVENT.id]: [SAMPLE_REMINDER] }}
        projectNames={{ prj_1: 'Checkout v4' }}
        goalNames={{ goal_1: 'Q4 Launch' }}
        issueLabels={{ iss_1: 'PROJ-242' }}
        memberNames={MEMBERS}
        currentUserId="usr_me"
        today={TUESDAY}
        nowSeconds={NOW}
        anchorMonth={MONDAY}
      />
    )

    const weekGrid = screen.getByTestId('calendar-week-grid')
    expect(within(weekGrid).getAllByTestId('calendar-day-column')).toHaveLength(
      7
    )
    expect(within(weekGrid).getByTestId('calendar-allday-band')).toHaveTextContent(
      'Launch week: Checkout v4'
    )
    expect(within(weekGrid).getByTestId('calendar-now-line')).toBeInTheDocument()
    expect(within(weekGrid).getByTestId('calendar-now-pill')).toHaveTextContent(
      '13:20'
    )

    // Phone fallback renders a single-day switcher and 1-column day grid
    const phoneDay = screen.getByTestId('calendar-phone-day-view')
    expect(within(phoneDay).getAllByRole('tab')).toHaveLength(7)
    expect(
      within(screen.getByTestId('calendar-phone-day-grid')).getAllByTestId(
        'calendar-day-column'
      )
    ).toHaveLength(1)

    // Open event popover from the week grid's timed meeting block
    const meetingTrigger = within(weekGrid).getByTestId('calendar-timed-block')
    expect(meetingTrigger).toHaveAttribute('data-tone', 'green')
    fireEvent.click(meetingTrigger)

    const popover = await screen.findByTestId('calendar-event-popover')
    expect(popover).toHaveTextContent('Customer call: Zalando')
    expect(popover).toHaveTextContent('2 attendees, 1 accepted')
    expect(within(popover).queryByText(/AI summary/i)).toBeNull()

    const chips = within(popover).getAllByTestId('event-linked-chip')
    expect(chips.map((c) => c.textContent)).toEqual([
      'Checkout v4',
      'Q4 Launch',
      'PROJ-242',
    ])

    // Switch popover tabs
    fireEvent.click(within(popover).getByRole('tab', { name: 'Notes' }))
    expect(popover).toHaveTextContent(
      'Review rollout milestones and sign-off checklist.'
    )
    fireEvent.click(within(popover).getByRole('tab', { name: /Reminders/ }))
    expect(popover).toHaveTextContent('30 minutes before the start')

    // RSVP from the popover footer
    fireEvent.click(within(popover).getByRole('button', { name: 'Accept' }))
    await waitFor(() =>
      expect(mocks.respondAttendee).toHaveBeenCalledWith(
        'evt_call',
        'usr_me',
        'accepted'
      )
    )
  })

  it('renders a single-day time grid when view is day', () => {
    render(
      <CalendarTimeGrid
        view="day"
        days={[TUESDAY]}
        entries={[]}
        eventsById={{}}
        remindersByEventId={{}}
        projectNames={{}}
        goalNames={{}}
        issueLabels={{}}
        memberNames={{}}
        currentUserId="usr_me"
        today={TUESDAY}
        nowSeconds={NOW}
        anchorMonth={MONDAY}
      />
    )

    const dayGrid = screen.getByTestId('calendar-day-grid')
    expect(within(dayGrid).getAllByTestId('calendar-day-column')).toHaveLength(1)
  })
})

describe('EventDetailWorkspace', () => {
  it('renders title, schedule, attendees, linked record chips, real section tabs without AI summary, and footer RSVP', async () => {
    const linkedRecords = buildEventLinkedRecords({
      projectId: 'prj_1',
      projectName: 'Checkout v4',
      goalId: 'goal_1',
      goalName: 'Q4 Launch',
      issueId: 'iss_1',
      issueIdentifier: 'PROJ-242',
    })

    render(
      <EventDetailWorkspace
        event={SAMPLE_EVENT}
        linkedRecords={linkedRecords}
        memberNames={MEMBERS}
        currentUserId="usr_me"
        nowSeconds={NOW}
        projectName="Checkout v4"
        goalName="Q4 Launch"
        issueIdentifier="PROJ-242"
        remindersSlot={<p>30 minutes before the start</p>}
      />
    )

    const card = screen.getByTestId('event-detail-card')
    expect(card).toHaveTextContent('Customer call: Zalando')
    expect(card).toHaveTextContent('In 40m')
    expect(card).toHaveTextContent('2 attendees, 1 accepted')
    expect(screen.queryByText(/AI summary/i)).toBeNull()

    const chips = screen.getAllByTestId('event-linked-chip')
    expect(chips.map((c) => c.textContent)).toEqual([
      'Checkout v4',
      'Q4 Launch',
      'PROJ-242',
    ])

    // Switch through existing sections: Notes, Attendees, Reminders
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'Review rollout milestones and sign-off checklist.'
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Attendees (2)' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Ada Lovelace')

    fireEvent.click(screen.getByRole('tab', { name: 'Reminders' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      '30 minutes before the start'
    )

    // Footer RSVP calls eventsClient.respondAttendee
    const rsvpBar = screen.getByTestId('event-rsvp-bar')
    fireEvent.click(within(rsvpBar).getByRole('button', { name: 'Accept' }))
    await waitFor(() =>
      expect(mocks.respondAttendee).toHaveBeenCalledWith(
        'evt_call',
        'usr_me',
        'accepted'
      )
    )
  })
})
