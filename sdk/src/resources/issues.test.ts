import { encodeFilterParam, type ViewGroup } from '../views/index.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'
import { clientIdentityHeaders } from '../client-compat.js'
import { SDK_VERSION } from '../sdk-version.js'
import type { Issue, IssueEvent } from '../types.js'

const defaultClientHeaders = clientIdentityHeaders({
  name: 'projects-sdk',
  version: SDK_VERSION,
})

const sampleType = {
  object: 'projects.work-item-type' as const,
  id: 'wit_task_1',
  tenantId: 'ten_1',
  key: 'task',
  name: 'Task',
  iconKey: 'circle-check',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

const sampleState = {
  object: 'projects.workflow-state' as const,
  id: 'wfs_todo_1',
  tenantId: 'ten_1',
  key: 'todo',
  name: 'Todo',
  category: 'unstarted',
  color: '#64748b',
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

const sampleIssue: Issue = {
  object: 'projects.issue',
  id: 'iss_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  projectKey: 'CONSOLE',
  number: 12,
  identifier: 'CONSOLE-12',
  title: 'Test issue',
  description: 'Issue description',
  status: 'todo',
  typeKey: 'task',
  type: sampleType,
  state: sampleState,
  goal: null,
  taskListId: null,
  cycleId: null,
  customFields: [],
  priority: 'high',
  assigneeUserId: 'usr_1',
  creatorUserId: 'usr_2',
  parentIssueId: null,
  estimate: 3,
  dueDate: 1700000000,
  plannedStartDate: null,
  plannedFinishDate: null,
  plannedDurationMinutes: null,
  percentComplete: null,
  blocked: false,
  relationCount: 0,
  dependencyCount: 0,
  position: 100,
  revision: 0,
  labels: [],
  commentCount: 0,
  subIssueCount: 0,
  startedAt: null,
  completedAt: null,
  canceledAt: null,
  createdAt: 1690000000,
  updatedAt: 1690000000,
}

const sampleEvent: IssueEvent = {
  object: 'projects.issue-event',
  id: 'evt_1',
  issueId: 'iss_1',
  actorUserId: 'usr_1',
  type: 'created',
  fromValue: null,
  toValue: 'CONSOLE-12',
  createdAt: 1690000000,
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function errorResponse(code: string, message: string, status = 404) {
  return new Response(
    JSON.stringify({ data: null, error: { code, message } }),
    {
      status,
      headers: { 'content-type': 'application/json' },
    }
  )
}

describe('resources — issues', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('checks a new Issue on its own route', async () => {
    const data = { object: 'issue.check', valid: true }
    fetch.mockResolvedValueOnce(jsonResponse(data))

    const result = await client.issues.check('org_1', { title: 'New' })

    expect(result).toEqual({ data, error: null })
    expect(fetch.mock.calls[0]![0]).toBe(
      'http://projects.test/v1/organizations/org_1/issues/check'
    )
  })

  it('keeps draft updates and discard revision on the private scoped resource', async () => {
    const id = '46151786-cee7-4fdb-971f-aff0ee1c7fd9'
    const fields = {
      title: '', description: null, projectId: null, teamId: null,
      templateId: null, status: null, priority: 'none' as const,
      assigneeUserId: null, dueDate: null,
    }
    fetch.mockResolvedValueOnce(jsonResponse({ id, revision: 1, updatedAt: 10, fields }, 201))
    expect((await client.issues.createDraft('org/1', fields)).data?.id).toBe(id)
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/v1/organizations/org%2F1/issue-drafts')
    fetch.mockResolvedValueOnce(jsonResponse({ id, revision: 2, updatedAt: 11, fields }))
    expect((await client.issues.updateDraft('org/1', id, 1, fields)).data?.revision).toBe(2)
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({ revision: 1, fields })
    fetch.mockResolvedValueOnce(jsonResponse({ id, deleted: true, object: 'projects.issue-draft' }))
    expect((await client.issues.discardDraft('org/1', id, 2)).data?.deleted).toBe(true)
    expect(String(fetch.mock.calls[2]?.[0])).toContain(`/${id}?revision=2`)
  })

  it('asks for the neighbours in the list an Issue was opened from', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({
      previous: null,
      next: { id: 'issue_2', identifier: 'ISS-2' },
    }))
    const result = await client.issues.neighbours('org/1', 'issue_1', {
      view: 'system:active',
      sort: [{ field: 'priority', direction: 'asc' }],
      actorUserId: 'user_1',
    })
    expect(result.data?.next?.identifier).toBe('ISS-2')
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/v1/organizations/org%2F1/issues/neighbours')
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('x-actor-user-id')).toBe('user_1')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      anchor: 'issue_1', view: 'system:active', sort: 'priority',
    })
  })

  it('list maps updatedSince, Team filters and startingAfter to the API query', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleIssue],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/issues',
      })
    )

    const result = await client.issues.list('org_1', {
      updatedSince: 1700000000,
      teamId: 'team_platform',
      startingAfter: 'iss_start_1',
    })
    expect(result.data?.object).toBe('list')
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/issues?team_id=team_platform&updated_since=1700000000&starting_after=iss_start_1',
      {
        method: 'GET',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('list serializes configured status keys without a fixed enum', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleIssue],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/issues',
      })
    )

    const result = await client.issues.list('org_1', {
      status: ['todo', 'ready-for-qa'],
    })
    expect(result.data?.object).toBe('list')
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/issues?status=todo,ready-for-qa',
      {
        method: 'GET',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('list omits undefined parameters entirely', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleIssue],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/issues',
      })
    )

    const result = await client.issues.list('org_1', {
      project: 'prj_1',
      assignee: undefined,
      status: undefined,
      q: undefined,
      limit: 25,
    })
    expect(result.data?.object).toBe('list')
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/issues?project=prj_1&limit=25',
      {
        method: 'GET',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('sends a view with its extra conditions and the caller', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_1/issues',
      })
    )
    const filter: ViewGroup = {
      logic: 'and',
      conditions: [
        { field: 'priority', operator: 'is-any-of', value: ['urgent'] },
      ],
    }
    const result = await client.issues.list('org_1', {
      view: 'system:active',
      filter,
      project: 'prj_1',
      actorUserId: 'usr_1',
    })
    expect(result.error).toBeNull()
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: 'system:active',
      filter: encodeFilterParam(filter),
      project: 'prj_1',
    })
    const headers = new Headers(fetch.mock.calls[0][1]?.headers)
    expect(headers.get('x-actor-user-id')).toBe('usr_1')
  })

  it('retrieve preserves enriched work-structure fields', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleIssue))

    const result = await client.issues.retrieve('org_1', 'CONSOLE-12')
    expect(result.data).toEqual(sampleIssue)
    expect(result.data?.typeKey).toBe('task')
    expect(result.data?.type?.id).toBe('wit_task_1')
    expect(result.data?.state?.key).toBe('todo')
    expect(result.data?.customFields).toEqual([])
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/issues/CONSOLE-12',
      {
        method: 'GET',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )

    fetch.mockResolvedValueOnce(jsonResponse(sampleIssue))
    const encodedResult = await client.issues.retrieve('org_1', 'CONSOLE/12')
    expect(encodedResult.data).toEqual(sampleIssue)
    expect(encodedResult.error).toBeNull()
  })

  it('a 404 response is returned as an error value, not thrown', async () => {
    fetch.mockResolvedValueOnce(
      errorResponse(
        'projects/issue-not-found',
        'The issue could not be found.',
        404
      )
    )

    const result = await client.issues.retrieve('org_1', 'nonexistent')
    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/issue-not-found',
      message: 'The issue could not be found.',
    })
    expect('httpStatus' in (result.error ?? {})).toBe(false)
  })

  it('a response failing schema validation is returned as an error value, not thrown', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.issue',
        id: 'iss_1',
        invalidField: true,
      })
    )

    const result = await client.issues.retrieve('org_1', 'iss_1')
    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/invalid-response',
      message: 'The Projects service returned an invalid response.',
    })
  })
  it('queries creator, status IDs and archived records through the canonical list', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      })
    )
    await client.issues.list('org_1', {
      creator: 'user_1',
      statusIds: ['wfs_1', 'wfs_2'],
      includeArchived: true,
    })
    const params = new URL(String(fetch.mock.calls[0][0])).searchParams
    expect(params.get('creator')).toBe('user_1')
    expect(params.get('status_ids')).toBe('wfs_1,wfs_2')
    expect(params.get('include_archived')).toBe('true')
  })

  it('paginates activity independently of Issue pagination', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [
          {
            ...sampleEvent,
            actorUserId: null,
            actorType: 'agent',
            actorId: 'codex',
          },
        ],
        has_more: true,
        total_count: null,
        url: '/events',
      })
    )
    const result = await client.issues.events.list('org_1', 'ISS-12', {
      limit: 5,
      startingAfter: 'event_previous',
    })
    expect(result.data?.data[0].actorType).toBe('agent')
    const params = new URL(String(fetch.mock.calls[0][0])).searchParams
    expect(params.get('limit')).toBe('5')
    expect(params.get('starting_after')).toBe('event_previous')
  })
})

describe('bulkUpdateIssuesInputSchema cap', () => {
  it('accepts 250 issue ids and rejects 251', async () => {
    const { bulkUpdateIssuesInputSchema } = await import('../types.js')
    const body = (n: number) => ({
      issueIds: Array.from({ length: n }, (_, i) => `iss_${i}`),
      operations: [{ type: 'archive' as const }],
    })
    expect(bulkUpdateIssuesInputSchema.safeParse(body(250)).success).toBe(true)
    expect(bulkUpdateIssuesInputSchema.safeParse(body(251)).success).toBe(false)
  })
})
