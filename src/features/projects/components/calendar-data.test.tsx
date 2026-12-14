// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_CALENDAR_PREFERENCES } from '@876/projects/preferences'

const mocks = vi.hoisted(() => ({
  calendar: vi.fn(),
  projects: vi.fn(),
  events: vi.fn(),
  reminders: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    calendar: { retrieve: mocks.calendar },
    projects: { list: mocks.projects },
    events: { list: mocks.events },
    reminders: { list: mocks.reminders },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {} }),
}))
vi.mock('./calendar-time-grid', () => ({ CalendarTimeGrid: () => null }))
import { CalendarData } from './calendar-data.js'

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('fetches the adjacent UTC day and renders the localized occurrence in a day list', async () => {
  const from = Date.UTC(2026, 11, 13) / 1000
  const occurrenceStart = Date.UTC(2026, 11, 14, 2) / 1000
  mocks.projects.mockResolvedValue({ data: { data: [] } })
  mocks.events.mockResolvedValue({ data: { data: [] } })
  mocks.reminders.mockResolvedValue({ data: { data: [] } })
  mocks.calendar.mockResolvedValue({
    data: {
      entries: [
        {
          id: 'eve_1',
          kind: 'event',
          projectId: 'prj_1',
          title: 'Evening call',
          allDay: false,
          occurrenceStart,
          occurrenceEnd: null,
        },
      ],
    },
  })

  render(
    await CalendarData({
      orgId: 'org_1',
      userId: 'usr_1',
      view: 'list',
      window: { from, to: from + 86_399, anchor: from },
      project: null,
      today: from,
      settings: {
        ...DEFAULT_CALENDAR_PREFERENCES,
        timeZone: 'America/Jamaica',
        hourCycle: '12',
        dateStyle: 'iso',
      },
    })
  )

  expect(mocks.calendar).toHaveBeenCalledWith('org_1', {
    from: from - 86_400,
    to: from + 172_799,
  })
  expect(
    screen.getByRole('heading', { name: '2026-12-13' })
  ).toBeInTheDocument()
  const event = screen.getByRole('link', { name: /evening call/i })
  expect(event).toHaveTextContent(/9:00\s*PM/)
  expect(event).toHaveAttribute('href', '/calendar/events/eve_1')
})
