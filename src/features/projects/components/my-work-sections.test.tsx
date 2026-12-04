import type {
  MyWork,
  MyWorkAgentIssue,
  MyWorkIssue,
} from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  MyWorkAgentWork,
  MyWorkAssigned,
  MyWorkCreated,
  MyWorkEvents,
  MyWorkHeadline,
  MyWorkNextIssues,
  MyWorkReminders,
} from './my-work-sections.js'
import type { MyWorkResult } from '@/types/issues'

const SEPTEMBER_20_2026 = Date.UTC(2026, 8, 20) / 1000

const noItems = { items: [], totalCount: 0, hasMore: false }

function myWork(overrides: Partial<MyWork> = {}): MyWork {
  return {
    object: 'my-work',
    userId: 'usr_1',
    assigned: noItems,
    created: noItems,
    agentWork: noItems,
    upcomingEvents: [],
    dueReminders: [],
    modules: { issues: true, calendar: true },
    sectionErrors: {},
    ...overrides,
  }
}

function loaded(data: MyWork): Promise<MyWorkResult> {
  return Promise.resolve({ data, error: null })
}

function issue(overrides: Partial<MyWorkIssue> = {}): MyWorkIssue {
  return {
    object: 'projects.my-work-issue',
    id: 'iss_1',
    projectId: 'prj_1',
    projectKey: 'APL',
    identifier: 'APL-12',
    title: 'Ship the calendar',
    status: 'Doing',
    statusCategory: 'started',
    priority: 'high',
    dueDate: SEPTEMBER_20_2026,
    plannedStartDate: null,
    plannedFinishDate: null,
    updatedAt: SEPTEMBER_20_2026,
    ...overrides,
  }
}

function agentIssue(
  status: string,
  overrides: Partial<MyWorkIssue> = {}
): MyWorkAgentIssue {
  return {
    ...issue(overrides),
    execution: { id: 'agex_1', status, startedAt: null },
  }
}

describe('MyWorkAssigned', () => {
  it('states that nothing is assigned', async () => {
    render(await MyWorkAssigned({ myWork: loaded(myWork()) }))

    expect(screen.getByText('Nothing assigned to you')).toBeInTheDocument()
  })

  it('links each work item to its record and shows key, project, priority and due date', async () => {
    render(
      await MyWorkAssigned({
        myWork: loaded(
          myWork({
            assigned: { items: [issue()], totalCount: 1, hasMore: false },
          })
        ),
      })
    )

    expect(screen.getByRole('link', { name: 'APL-12' })).toHaveAttribute(
      'href',
      '/issues/APL-12'
    )
    expect(screen.getByText('Ship the calendar')).toBeInTheDocument()
    expect(screen.getByText('APL')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByText('Due Sep 20, 2026')).toBeInTheDocument()
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument()
  })

  it('names the status category when there is no due date', async () => {
    render(
      await MyWorkAssigned({
        myWork: loaded(
          myWork({
            assigned: {
              items: [issue({ dueDate: null, statusCategory: 'unstarted' })],
              totalCount: 1,
              hasMore: false,
            },
          })
        ),
      })
    )

    expect(screen.getByText('Not started')).toBeInTheDocument()
  })

  it('says how many are shown when the section holds more', async () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      issue({ id: `iss_${index}`, identifier: `APL-${index}` })
    )
    render(
      await MyWorkAssigned({
        myWork: loaded(
          myWork({ assigned: { items, totalCount: 73, hasMore: true } })
        ),
      })
    )

    expect(screen.getByText('Showing 50 of 73')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute(
      'href',
      '/issues?view=mine'
    )
  })

  it('reports a section that could not be loaded without saying nothing is assigned', async () => {
    render(
      await MyWorkAssigned({
        myWork: loaded(
          myWork({
            sectionErrors: {
              assigned: { code: 'projects/internal-error', message: 'Down.' },
            },
          })
        ),
      })
    )

    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('Down.')).toBeInTheDocument()
    expect(
      screen.queryByText('Nothing assigned to you')
    ).not.toBeInTheDocument()
  })

  it('reports a failed request', async () => {
    render(
      await MyWorkAssigned({
        myWork: Promise.resolve({
          data: null,
          error: { code: 'projects/unavailable', message: 'Down.' },
        }),
      })
    )

    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
  })

  it('says Issues are turned off instead of showing an empty list', async () => {
    render(
      await MyWorkAssigned({
        myWork: loaded(myWork({ modules: { issues: false, calendar: true } })),
      })
    )

    expect(
      screen.getByText('Issues are turned off for this organization.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Nothing assigned to you')
    ).not.toBeInTheDocument()
  })
})

describe('MyWorkCreated', () => {
  it('states that nothing was created', async () => {
    render(await MyWorkCreated({ myWork: loaded(myWork()) }))

    expect(
      screen.getByText('Nothing created by you or your agents')
    ).toBeInTheDocument()
  })

  it('lists Issues created by me or my agents', async () => {
    render(
      await MyWorkCreated({
        myWork: loaded(
          myWork({
            created: {
              items: [issue({ identifier: 'APL-30' })],
              totalCount: 1,
              hasMore: false,
            },
          })
        ),
      })
    )

    expect(screen.getByRole('link', { name: 'APL-30' })).toBeInTheDocument()
  })

  it('shows its own error and keeps working sections apart', async () => {
    render(
      await MyWorkCreated({
        myWork: loaded(
          myWork({
            sectionErrors: {
              created: { code: 'projects/internal-error', message: 'Down.' },
            },
          })
        ),
      })
    )

    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
  })
})

describe('MyWorkAgentWork', () => {
  it('states that no agent is working', async () => {
    render(await MyWorkAgentWork({ myWork: loaded(myWork()) }))

    expect(
      screen.getByText('None of your agents are working on an Issue right now')
    ).toBeInTheDocument()
  })

  it('shows the execution status on each row', async () => {
    render(
      await MyWorkAgentWork({
        myWork: loaded(
          myWork({
            agentWork: {
              items: [
                agentIssue('running'),
                agentIssue('queued', { id: 'iss_2', identifier: 'APL-13' }),
              ],
              totalCount: 2,
              hasMore: false,
            },
          })
        ),
      })
    )

    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByText('Queued')).toBeInTheDocument()
  })

  it('shows its own error', async () => {
    render(
      await MyWorkAgentWork({
        myWork: loaded(
          myWork({
            sectionErrors: {
              agentWork: { code: 'projects/internal-error', message: 'Down.' },
            },
          })
        ),
      })
    )

    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
  })
})

describe('MyWorkEvents', () => {
  it('shows an event failure without claiming there are no events', async () => {
    render(
      await MyWorkEvents({
        myWork: loaded(
          myWork({
            sectionErrors: {
              upcomingEvents: {
                code: 'projects/internal-error',
                message: 'Unavailable.',
              },
            },
          })
        ),
      })
    )
    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
    expect(screen.queryByText('No upcoming events')).not.toBeInTheDocument()
  })

  it('says Calendar is turned off instead of showing no events', async () => {
    render(
      await MyWorkEvents({
        myWork: loaded(myWork({ modules: { issues: true, calendar: false } })),
      })
    )

    expect(
      screen.getByText('Calendar is turned off for this organization.')
    ).toBeInTheDocument()
    expect(screen.queryByText('No upcoming events')).not.toBeInTheDocument()
  })

  it('states that nothing is upcoming', async () => {
    render(await MyWorkEvents({ myWork: loaded(myWork()) }))

    expect(screen.getByText('No upcoming events')).toBeInTheDocument()
  })

  it('links each upcoming event to its event page', async () => {
    render(
      await MyWorkEvents({
        myWork: loaded(
          myWork({
            upcomingEvents: [
              {
                object: 'projects.event',
                id: 'evt_1',
                tenantId: 'tnt_1',
                projectId: 'prj_1',
                goalId: null,
                issueId: null,
                kind: 'meeting',
                title: 'Design review',
                description: null,
                startsAt: SEPTEMBER_20_2026,
                endsAt: null,
                allDay: false,
                location: null,
                meetingUrl: null,
                createdBy: 'usr_1',
                recurrence: null,
                attendees: [],
              },
            ],
          })
        ),
      })
    )

    expect(screen.getByRole('link', { name: 'Design review' })).toHaveAttribute(
      'href',
      '/calendar/events/evt_1'
    )
  })
})

describe('MyWorkReminders', () => {
  it('shows a reminder failure without claiming nothing is due', async () => {
    render(
      await MyWorkReminders({
        myWork: loaded(
          myWork({
            sectionErrors: {
              dueReminders: {
                code: 'projects/internal-error',
                message: 'Unavailable.',
              },
            },
          })
        ),
      })
    )
    expect(
      screen.getByText('This section could not be loaded')
    ).toBeInTheDocument()
    expect(screen.queryByText('No reminders due')).not.toBeInTheDocument()
  })

  it('says Calendar is turned off instead of showing no reminders', async () => {
    render(
      await MyWorkReminders({
        myWork: loaded(myWork({ modules: { issues: true, calendar: false } })),
      })
    )

    expect(
      screen.getByText('Calendar is turned off for this organization.')
    ).toBeInTheDocument()
    expect(screen.queryByText('No reminders due')).not.toBeInTheDocument()
  })

  it('states that nothing is due', async () => {
    render(await MyWorkReminders({ myWork: loaded(myWork()) }))

    expect(screen.getByText('No reminders due')).toBeInTheDocument()
  })

  it('says when a due reminder is due, without promising delivery', async () => {
    render(
      await MyWorkReminders({
        myWork: loaded(
          myWork({
            dueReminders: [
              {
                object: 'projects.reminder',
                id: 'rem_1',
                tenantId: 'tnt_1',
                issueId: 'iss_1',
                goalId: null,
                eventId: null,
                remindAt: null,
                offsetMinutesBeforeDue: 120,
                recurrence: null,
                channel: 'in-app',
                createdBy: 'usr_1',
                active: true,
                createdAt: 0,
                updatedAt: 0,
                dueAt: SEPTEMBER_20_2026,
              },
            ],
          })
        ),
      })
    )

    expect(
      screen.getByText('Due 2 hours before the due date')
    ).toBeInTheDocument()
    expect(screen.queryByText(/notify|email|sent/i)).not.toBeInTheDocument()
  })
})

describe('MyWorkHeadline', () => {
  const metric = (key: string, value: string) => ({
    object: 'metric-result' as const,
    status: 'ok' as const,
    key,
    unit: 'count' as const,
    temporal: 'snapshot' as const,
    window: { kind: 'as-of' as const, asOf: 1, timezone: 'UTC' },
    comparisonWindow: null,
    granularity: null,
    groups: [
      { currency: null, value, previous: null, series: null, breakdown: null },
    ],
    computedAt: 1,
    dataAsOf: 1,
  })
  const metrics = Promise.resolve({
    byKey: {
      'issues-in-progress': metric('issues-in-progress', '4'),
      'issues-overdue': metric('issues-overdue', '2'),
    },
    error: null,
  })

  it('shows counts equal to the section totals', async () => {
    const items = [issue()]
    render(
      await MyWorkHeadline({
        myWork: loaded(
          myWork({
            assigned: { items, totalCount: 73, hasMore: true },
            agentWork: {
              items: [agentIssue('running')],
              totalCount: 9,
              hasMore: true,
            },
          })
        ),
        metrics,
      })
    )
    expect(screen.getByRole('region', { name: 'Assigned' })).toHaveTextContent(
      '73'
    )
    expect(
      screen.getByRole('region', { name: 'Agents working' })
    ).toHaveTextContent('9')
    expect(
      screen.getByRole('region', { name: 'In progress' })
    ).toHaveTextContent('4')
    expect(screen.getByRole('region', { name: 'Overdue' })).toHaveTextContent(
      '2'
    )
  })

  it('shows unavailable states instead of zero when data failed', async () => {
    render(
      await MyWorkHeadline({
        myWork: loaded(
          myWork({
            sectionErrors: {
              assigned: { code: 'x', message: 'Assigned failed' },
            },
          })
        ),
        metrics: Promise.resolve({
          byKey: {},
          error: 'Metrics could not be loaded',
        }),
      })
    )
    expect(screen.getByRole('region', { name: 'Assigned' })).toHaveTextContent(
      'Assigned failed'
    )
    expect(screen.getByRole('region', { name: 'Overdue' })).toHaveTextContent(
      'Metrics could not be loaded'
    )
  })
})

describe('MyWorkNextIssues', () => {
  it('states that there is nothing to resolve', async () => {
    render(
      await MyWorkNextIssues({
        suggestions: Promise.resolve({
          status: 'ok',
          suggestions: [],
          cycles: [],
        }),
      })
    )

    expect(screen.getByText('No dependencies to resolve.')).toBeInTheDocument()
  })
})
