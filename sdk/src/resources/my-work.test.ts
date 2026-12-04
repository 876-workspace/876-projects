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
    assigned: emptySection,
    created: emptySection,
    agentWork: emptySection,
    upcomingEvents: [],
    dueReminders: [],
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
