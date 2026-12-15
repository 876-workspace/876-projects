import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { myWorkSchema } from '../types.js'
import { createMyWorkResource } from './my-work.js'

import { testCredential } from '../test-credential.js'

describe('my-work resource', () => {
  const resource = createMyWorkResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('retrieves my work for a user', async () => {
    await resource.retrieve('org 1', 'usr_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/my-work?userId=usr_1',
        signal: undefined,
      },
      myWorkSchema
    )
  })

  it('encodes user ids in the my-work path', async () => {
    await resource.retrieve('org 1', 'usr 2')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/my-work?userId=usr+2',
      }),
      myWorkSchema
    )
  })

  const emptySection = { items: [], totalCount: 0, hasMore: false }
  const base = {
    object: 'my-work',
    userId: 'usr_1',
    scope: 'user',
    assigned: emptySection,
    created: emptySection,
    agentWork: emptySection,
    upcomingEvents: [],
    dueReminders: [],
    needsYou: { count: 0 },
    inProgress: emptySection,
    delegated: emptySection,
    due: emptySection,
    agenda: emptySection,
    completedToday: emptySection,
    sectionStates: {
      assigned: 'empty',
      teamIssues: 'empty',
      assignedGoals: 'not_configured',
      created: 'empty',
      agentWork: 'empty',
      upcomingEvents: 'empty',
      dueReminders: 'empty',
      needsYou: 'empty',
      inProgress: 'empty',
      delegated: 'empty',
      due: 'empty',
      agenda: 'empty',
      completedToday: 'empty',
    },
    modules: { issues: true, calendar: true },
    sectionErrors: {},
  }
  const issue = {
    object: 'projects.my-work-issue',
    id: 'iss_1',
    projectId: 'prj_1',
    projectKey: 'APL',
    identifier: 'APL-1',
    title: 'Ship it',
    status: 'In progress',
    statusCategory: 'started',
    priority: 'high',
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    updatedAt: 1788000000,
  }

  it('parses the four sections and the module flags', () => {
    const data = {
      ...base,
      assigned: { items: [issue], totalCount: 51, hasMore: true },
      created: { items: [issue], totalCount: 1, hasMore: false },
      agentWork: {
        items: [
          {
            ...issue,
            execution: { id: 'agex_1', status: 'running', startedAt: null },
          },
        ],
        totalCount: 1,
        hasMore: false,
      },
      modules: { issues: true, calendar: false },
    }
    expect(myWorkSchema.parse(data)).toEqual(data)
  })

  it('parses the Today sections, agent states and section states', () => {
    const data = {
      ...base,
      needsYou: { count: 2 },
      delegated: {
        items: [
          {
            ...issue,
            statusCategory: 'completed',
            runId: 'run_1',
            agentState: 'ready-for-review',
            execution: null,
          },
        ],
        totalCount: 1,
        hasMore: false,
      },
      due: {
        items: [{ ...issue, dueBucket: 'overdue' }],
        totalCount: 1,
        hasMore: false,
      },
      agenda: {
        items: [
          {
            object: 'projects.my-work-agenda-item',
            kind: 'reminder',
            id: 'prjrem_1',
            title: null,
            startsAt: 1788000000,
            endsAt: null,
            allDay: false,
            projectId: null,
            issueId: 'iss_1',
          },
        ],
        totalCount: 1,
        hasMore: false,
      },
      completedToday: {
        items: [
          {
            ...issue,
            statusCategory: 'completed',
            completedAt: 1788000500,
            completedBy: 'agent',
          },
        ],
        totalCount: 1,
        hasMore: false,
      },
    }
    expect(myWorkSchema.parse(data)).toEqual(data)
  })

  it('accepts only the seven agent states and the four section states', () => {
    const delegated = (agentState: string) => ({
      ...base,
      delegated: {
        items: [
          { ...issue, runId: 'run_1', agentState, execution: null },
        ],
        totalCount: 1,
        hasMore: false,
      },
    })
    for (const state of [
      'running',
      'needs-input',
      'needs-approval',
      'failed',
      'stale',
      'ready-for-review',
      'canceled',
    ])
      expect(myWorkSchema.safeParse(delegated(state)).success).toBe(true)
    expect(myWorkSchema.safeParse(delegated('accepted')).success).toBe(false)
    expect(
      myWorkSchema.safeParse({
        ...base,
        sectionStates: { ...base.sectionStates, assigned: 'loading' },
      }).success
    ).toBe(false)
  })

  it('passes the subject through when asked', async () => {
    await resource.retrieve('org_1', 'usr_1', { subject: 'usr_1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org_1/my-work?userId=usr_1&subject=usr_1',
      }),
      myWorkSchema
    )
  })

  it('rejects an agent work item without its execution', () => {
    expect(
      myWorkSchema.safeParse({
        ...base,
        agentWork: { items: [issue], totalCount: 1, hasMore: false },
      }).success
    ).toBe(false)
  })

  it('rejects a closed status category and the retired assignedIssues field', () => {
    expect(
      myWorkSchema.safeParse({
        ...base,
        assigned: {
          items: [{ ...issue, statusCategory: 'completed' }],
          totalCount: 1,
          hasMore: false,
        },
      }).success
    ).toBe(false)
    const { assigned: _assigned, ...withoutAssigned } = base
    expect(
      myWorkSchema.safeParse({ ...withoutAssigned, assignedIssues: [] }).success
    ).toBe(false)
  })

  it('preserves section errors for every section', () => {
    expect(myWorkSchema.parse(base)).toEqual(base)
    const partial = {
      ...base,
      sectionErrors: {
        assigned: { code: 'projects/internal-error', message: 'Down.' },
        agentWork: { code: 'projects/internal-error', message: 'Down.' },
        dueReminders: {
          code: 'projects/internal-error',
          message: 'Unavailable.',
        },
      },
    }
    expect(myWorkSchema.parse(partial)).toEqual(partial)
    expect(
      myWorkSchema.safeParse({
        ...base,
        sectionErrors: { created: {} },
      }).success
    ).toBe(false)
  })
})
