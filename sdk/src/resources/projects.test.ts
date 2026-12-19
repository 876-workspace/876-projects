import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'
import { clientIdentityHeaders } from '../client-compat.js'
import { SDK_VERSION } from '../sdk-version.js'
import type { Comment, Label, Project, ProjectMember } from '../types.js'

const defaultClientHeaders = clientIdentityHeaders({
  name: 'projects-sdk',
  version: SDK_VERSION,
})

const sampleProject: Project = {
  object: 'projects.project',
  id: 'prj_1',
  tenantId: 'ten_1',
  name: 'Console App',
  key: 'CONSOLE',
  slug: 'console-app',
  description: 'Console application project',
  leadUserId: 'usr_lead',
  leadMembershipId: null,
  visibility: 'organization',
  priority: 'none',
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  status: 'active',
  health: 'on-track',
  startDate: 1680000000,
  targetDate: 1700000000,
  nextIssueNumber: 13,
  customerId: null,
  defaultWorkItemTypeId: 'wit_task_1',
  position: 0,
  archivedAt: null,
  createdAt: 1680000000,
  updatedAt: 1690000000,
  memberCount: 2,
  updateCadence: 'off',
  updateStale: false,
  nextUpdateDue: null,
  customFields: [],
}

const sampleMember: ProjectMember = {
  object: 'projects.project-member',
  id: 'pm_1',
  projectId: 'prj_1',
  userId: 'usr_1',
  role: 'member',
  createdAt: 1680000000,
}

const sampleLabel: Label = {
  object: 'projects.label',
  id: 'lbl_1',
  tenantId: 'ten_1',
  name: 'frontend',
  color: '#3b82f6',
  description: 'Frontend work',
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

const sampleComment: Comment = {
  object: 'projects.comment',
  id: 'cmt_1',
  tenantId: 'ten_1',
  issueId: 'iss_1',
  authorUserId: 'usr_1',
  body: 'Sample comment body',
  createdAt: 1680000000,
  updatedAt: 1680000000,
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — projects', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('overview, progress, drilldown, history and labels hit the Project sub-routes', async () => {
    const progress = {
      object: 'projects.project-progress',
      schemaVersion: 1,
      projectId: 'prj_1',
      generatedAt: 1690000000,
      work: {
        total: 0,
        completed: 0,
        started: 0,
        notStarted: 0,
        canceled: 0,
        countRatio: null,
        estimate: { total: 0, completed: 0, unestimated: 0, ratio: null },
      },
      runs: { active: 0, completed: 0, failed: 0 },
      verification: {
        verified: 0,
        pending: 0,
        failed: 0,
        checks: { verified: 0, pending: 0, failed: 0, skipped: 0 },
        criteria: { verified: 0, pending: 0, failed: 0 },
      },
      documentation: { current: 0, pending: 0 },
    }
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-overview',
        schemaVersion: 1,
        project: sampleProject,
        teams: [],
        members: [],
        collaborators: [],
        labels: [sampleLabel],
        progress,
        recentActivity: [],
        totals: { teams: 0, members: 0, collaborators: 0, labels: 1 },
      })
    )
    const overview = await client.projects.overview('org_1', 'prj_1')
    expect(overview.error).toBeNull()
    expect(overview.data?.progress.work.countRatio).toBeNull()

    fetch.mockResolvedValueOnce(jsonResponse(progress))
    expect(
      (await client.projects.progress.get('org_1', 'prj_1')).error
    ).toBeNull()

    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-progress-drilldown',
        schemaVersion: 1,
        projectId: 'prj_1',
        dimension: 'work',
        bucket: 'completed',
        count: 0,
        items: [],
        hasMore: false,
      })
    )
    await client.projects.progress.drilldown('org_1', 'prj_1', 'work', {
      bucket: 'completed',
      limit: 5,
    })

    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'projects.project-progress-history',
        schemaVersion: 1,
        projectId: 'prj_1',
        basis: 'work-progress',
        generatedAt: 1732000000,
        points: [],
      })
    )
    await client.projects.progress.history('org_1', 'prj_1', { days: 14 })

    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleLabel],
        has_more: false,
        total_count: 1,
        url: '/labels',
      })
    )
    const set = await client.projects.labels.set('org_1', 'prj_1', {
      labelIds: ['lbl_1'],
    })
    expect(set.data?.data).toEqual([sampleLabel])

    const calls = fetch.mock.calls.map(([url, init]) => [
      url,
      (init as RequestInit).method,
    ])
    expect(calls).toEqual([
      [
        'http://projects.test/v1/organizations/org_1/projects/prj_1/overview',
        'GET',
      ],
      [
        'http://projects.test/v1/organizations/org_1/projects/prj_1/progress',
        'GET',
      ],
      [
        'http://projects.test/v1/organizations/org_1/projects/prj_1/progress/work?bucket=completed&limit=5',
        'GET',
      ],
      [
        'http://projects.test/v1/organizations/org_1/projects/prj_1/progress/history?days=14',
        'GET',
      ],
      [
        'http://projects.test/v1/organizations/org_1/projects/prj_1/labels',
        'PUT',
      ],
    ])
  })

  it('opts into archived labels and preserves sort position and archive timestamp', async () => {
    const archived = { ...sampleLabel, position: 10, archivedAt: 1690000000 }
    fetch.mockResolvedValueOnce(jsonResponse({
      object: 'list', data: [archived], has_more: false, total_count: 1, url: '/labels',
    }))
    const list = await client.labels.list('org_1', { includeArchived: true })
    expect(list.data?.data).toEqual([archived])
    expect(fetch.mock.calls[0]?.[0]).toBe('http://projects.test/v1/organizations/org_1/labels?include_archived=true')
    fetch.mockResolvedValueOnce(jsonResponse({ ...archived, archivedAt: null }))
    await client.labels.update('org_1', archived.id, { archived: false })
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({ archived: false })
  })

  it('rejects a progress payload with an unknown schemaVersion', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({ object: 'projects.project-progress', schemaVersion: 2 })
    )
    const result = await client.projects.progress.get('org_1', 'prj_1')
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('list maps includeArchived → include_archived', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleProject],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/projects?include_archived=true',
      })
    )

    const result = await client.projects.list('org_1', {
      includeArchived: true,
    })
    expect(result.data).toEqual({
      object: 'list',
      data: [sampleProject],
      has_more: false,
      total_count: 1,
      url: '/v1/organizations/org_1/projects?include_archived=true',
    })
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects?include_archived=true',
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

  it('members.create targets /projects/:id/members', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleMember, 201))

    const input = { userId: 'usr_1', role: 'member' as const }
    const result = await client.projects.members.create('org_1', 'prj_1', input)
    expect(result.data).toEqual(sampleMember)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/members',
      {
        method: 'POST',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
        body: JSON.stringify(input),
      }
    )
  })

  it('members.delete targets /projects/:id/members/:userId with the user id encoded', async () => {
    const tombstone = {
      object: 'projects.project-member',
      id: 'pm_1',
      deleted: true as const,
    }
    fetch.mockResolvedValueOnce(jsonResponse(tombstone))

    const result = await client.projects.members.delete(
      'org_1',
      'prj_1',
      'user special/1'
    )
    expect(result.data).toEqual(tombstone)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/members/user%20special%2F1',
      {
        method: 'DELETE',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('delete parses the tombstone shape', async () => {
    const tombstone = {
      object: 'projects.project',
      id: 'prj_1',
      deleted: true as const,
    }
    fetch.mockResolvedValueOnce(jsonResponse(tombstone))

    const result = await client.projects.delete('org_1', 'prj_1')
    expect(result.data).toEqual(tombstone)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1',
      {
        method: 'DELETE',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('create forwards a project-level default work item type', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleProject, 201))

    const input = {
      name: 'Console App',
      key: 'CONSOLE',
      description: 'Console application project',
      status: 'active' as const,
      health: 'on-track' as const,
      defaultWorkItemTypeId: 'wit_task_1',
    }

    const result = await client.projects.create('org_1', input)
    expect(result.data).toEqual(sampleProject)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects',
      {
        method: 'POST',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
        body: JSON.stringify(input),
      }
    )
  })

  it('create forwards actorUserId and actorMembershipId headers when provided', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleProject, 201))

    const input = { name: 'Console App' }
    await client.projects.create('org_1', input, {
      actorUserId: 'usr_creator',
      actorMembershipId: 'mem_creator',
    })

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects',
      {
        method: 'POST',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
          'x-actor-user-id': 'usr_creator',
          'x-actor-membership-id': 'mem_creator',
        },
        body: JSON.stringify(input),
      }
    )
  })

  it('retrieve preserves the project-level default work item type', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleProject))

    const result = await client.projects.retrieve('org_1', 'prj 1')
    expect(result.data).toEqual(sampleProject)
    expect(result.data?.defaultWorkItemTypeId).toBe('wit_task_1')
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj%201',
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

  it('update can clear a project-level default work item type', async () => {
    const updated = {
      ...sampleProject,
      status: 'paused' as const,
      defaultWorkItemTypeId: null,
    }
    fetch.mockResolvedValueOnce(jsonResponse(updated))

    const input = {
      status: 'paused' as const,
      defaultWorkItemTypeId: null,
    }
    const result = await client.projects.update('org_1', 'prj_1', input)
    expect(result.data).toEqual(updated)
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1',
      {
        method: 'PATCH',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
        body: JSON.stringify(input),
      }
    )
  })

  it('forwards project visibility on list, create, and update', async () => {
    const privateProject = { ...sampleProject, visibility: 'private' as const }
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [privateProject],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/projects?visibility=private',
      })
    )
    const listed = await client.projects.list('org_1', {
      visibility: 'private',
    })
    expect(listed.error).toBeNull()
    expect(listed.data?.data[0]?.visibility).toBe('private')
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/projects?visibility=private',
      expect.objectContaining({ method: 'GET' })
    )

    fetch.mockResolvedValueOnce(jsonResponse(privateProject, 201))
    const created = await client.projects.create('org_1', {
      name: 'Secret',
      visibility: 'private',
    })
    expect(created.error).toBeNull()
    expect(created.data?.visibility).toBe('private')
    expect(JSON.parse((fetch.mock.calls.at(-1)?.[1] as RequestInit).body as string)).toEqual({
      name: 'Secret',
      visibility: 'private',
    })

    fetch.mockResolvedValueOnce(jsonResponse(sampleProject))
    const updated = await client.projects.update('org_1', 'prj_1', {
      visibility: 'organization',
    })
    expect(updated.error).toBeNull()
    expect(updated.data?.visibility).toBe('organization')
    expect(JSON.parse((fetch.mock.calls.at(-1)?.[1] as RequestInit).body as string)).toEqual({
      visibility: 'organization',
    })
  })

  it('members.list sends GET /v1/organizations/:org/projects/:id/members', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleMember],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/projects/prj_1/members',
      })
    )

    const result = await client.projects.members.list('org_1', 'prj_1')
    expect(result.data).toEqual({
      object: 'list',
      data: [sampleMember],
      has_more: false,
      total_count: 1,
      url: '/v1/organizations/org_1/projects/prj_1/members',
    })
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/projects/prj_1/members',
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

  it('labels resource performs CRUD operations against label endpoints', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleLabel],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/labels',
      })
    )

    const listResult = await client.labels.list('org_1')
    expect(listResult.data?.data).toEqual([sampleLabel])
    expect(listResult.error).toBeNull()

    fetch.mockResolvedValueOnce(jsonResponse(sampleLabel, 201))
    const createResult = await client.labels.create('org_1', {
      name: 'frontend',
      color: '#3b82f6',
    })
    expect(createResult.data).toEqual(sampleLabel)
    expect(createResult.error).toBeNull()

    fetch.mockResolvedValueOnce(
      jsonResponse({ object: 'projects.label', id: 'lbl_1', deleted: true })
    )
    const deleteResult = await client.labels.delete('org_1', 'lbl_1')
    expect(deleteResult.data?.deleted).toBe(true)
    expect(deleteResult.error).toBeNull()
  })

  it('comments resource uses privileged internal comment endpoints without actor identity parameters', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleComment],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_1/issues/CONSOLE-12/comments?limit=10',
      })
    )

    const listResult = await client.comments.list('org_1', 'CONSOLE-12', {
      limit: 10,
    })
    expect(listResult.data?.data).toEqual([sampleComment])
    expect(listResult.error).toBeNull()

    fetch.mockResolvedValueOnce(jsonResponse(sampleComment))
    const retrieveResult = await client.comments.retrieve(
      'org_1',
      'CONSOLE-12',
      'cmt_1'
    )
    expect(retrieveResult.data).toEqual(sampleComment)

    fetch.mockResolvedValueOnce(jsonResponse(sampleComment, 201))
    const createResult = await client.comments.create('org_1', 'CONSOLE-12', {
      body: 'Sample comment body',
      authorUserId: 'usr_1',
    })
    expect(createResult.data).toEqual(sampleComment)
    expect(createResult.error).toBeNull()

    const updatedComment = { ...sampleComment, body: 'Updated body' }
    fetch.mockResolvedValueOnce(jsonResponse(updatedComment))
    const updateResult = await client.comments.update(
      'org_1',
      'CONSOLE-12',
      'cmt_1',
      { body: 'Updated body' }
    )
    expect(updateResult.data).toEqual(updatedComment)
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/issues/CONSOLE-12/comments/cmt_1',
      {
        method: 'PATCH',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
        body: JSON.stringify({ body: 'Updated body' }),
      }
    )

    fetch.mockResolvedValueOnce(
      jsonResponse({ object: 'projects.comment', id: 'cmt_1', deleted: true })
    )
    const deleteResult = await client.comments.delete(
      'org_1',
      'CONSOLE-12',
      'cmt_1'
    )
    expect(deleteResult.data?.deleted).toBe(true)
    expect(deleteResult.error).toBeNull()
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/issues/CONSOLE-12/comments/cmt_1',
      {
        method: 'DELETE',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
      }
    )
  })
})
