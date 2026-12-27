import type {
  MyWork,
  MyWorkAgentIssue,
  MyWorkIssue,
  MyWorkSchedule,
} from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  MyWorkAgentWork,
  MyWorkAssigned,
  MyWorkEvents,
  MyWorkHeadline,
  MyWorkReminders,
} from './my-work-sections.js'
import type { MyWorkResult, MyWorkScheduleResult } from '@/types/issues'

const SEPTEMBER_20_2026 = Date.UTC(2026, 8, 20) / 1000

const noItems = { items: [], totalCount: 0, hasMore: false }
const allEmpty: MyWork['sectionStates'] = {
  assigned: 'empty',
  teamIssues: 'empty',
  assignedGoals: 'empty',
  created: 'empty',
  agentWork: 'empty',
  needsYou: 'empty',
  inProgress: 'empty',
  delegated: 'empty',
  due: 'empty',
  completedToday: 'empty',
}

function myWork(overrides: Partial<MyWork> = {}): MyWork {
  return {
    object: 'my-work',
    userId: 'usr_1',
    assigned: noItems,
    created: noItems,
    agentWork: noItems,
    scope: 'user',
    needsYou: { count: 0 },
    inProgress: noItems,
    delegated: noItems,
    due: noItems,
    completedToday: noItems,
    sectionStates: allEmpty,
    modules: { issues: true },
    sectionErrors: {},
    ...overrides,
  }
}

function loaded(data: MyWork): Promise<MyWorkResult> {
  return Promise.resolve({ data, error: null })
}

function schedule(
  overrides: Partial<MyWorkSchedule> = {}
): Promise<MyWorkScheduleResult> {
  return Promise.resolve({
    data: {
      object: 'my-work-schedule',
      userId: 'usr_1',
      upcomingEvents: [],
      dueReminders: [],
      agenda: noItems,
      sectionStates: {
        upcomingEvents: 'empty',
        dueReminders: 'empty',
        agenda: 'empty',
      },
      modules: { calendar: true },
      sectionErrors: {},
      ...overrides,
    },
    error: null,
  })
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
      '/issues?view=system%3Amine'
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
        myWork: loaded(myWork({ modules: { issues: false } })),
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

describe('MyWorkAgentWork', () => {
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
        schedule: schedule(
          {
            sectionErrors: {
              upcomingEvents: {
                code: 'projects/internal-error',
                message: 'Unavailable.',
              },
            },
          }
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
        schedule: schedule({ modules: { calendar: false } }),
      })
    )

    expect(
      screen.getByText('Calendar is turned off for this organization.')
    ).toBeInTheDocument()
    expect(screen.queryByText('No upcoming events')).not.toBeInTheDocument()
  })
})

describe('MyWorkReminders', () => {
  it('shows a reminder failure without claiming nothing is due', async () => {
    render(
      await MyWorkReminders({
        schedule: schedule(
          {
            sectionErrors: {
              dueReminders: {
                code: 'projects/internal-error',
                message: 'Unavailable.',
              },
            },
          }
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
        schedule: schedule({ modules: { calendar: false } }),
      })
    )

    expect(
      screen.getByText('Calendar is turned off for this organization.')
    ).toBeInTheDocument()
    expect(screen.queryByText('No reminders due')).not.toBeInTheDocument()
  })

  it('says when a due reminder is due, without promising delivery', async () => {
    render(
      await MyWorkReminders({
        schedule: schedule(
          {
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
          }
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
    const overdue = screen.getByRole('region', { name: 'Overdue' })
    expect(overdue).toHaveTextContent('Unavailable')
    expect(overdue).not.toHaveTextContent('Metrics could not be loaded')
  })
})
