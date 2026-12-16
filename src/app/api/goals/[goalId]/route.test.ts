import { readApiResult } from '@876/projects/shared/core/client/index'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    goals: {
      retrieve: mocks.retrieve,
      update: mocks.update,
      delete: mocks.delete,
    },
  },
}))
const { DELETE, GET, PATCH } = await import('./route.js')
const context = { params: Promise.resolve({ goalId: 'ms_1' }) }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    orgId: 'org_1',
    userId: 'usr_1',
    response: null,
  })
  mocks.retrieve.mockResolvedValue({
    data: { object: 'projects.goal', id: 'ms_1', name: 'Auth' },
    error: null,
  })
})

describe('PATCH /api/goals/[goalId]', () => {
  it('forwards a cleared parent along with the goal summary', async () => {
    mocks.update.mockResolvedValue({ data: { id: 'ms_1', parentGoalId: null }, error: null })
    const response = await PATCH(
      new Request('http://localhost/api/goals/ms_1', {
        method: 'PATCH',
        body: JSON.stringify({ parentGoalId: null, summary: 'Launch readiness' }),
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'ms_1', {
      parentGoalId: null,
      summary: 'Launch readiness',
      actorUserId: 'usr_1',
    })
  })
})
describe('GET /api/goals/[goalId]', () => {
  it('retrieves the goal', async () => {
    const response = await GET(
      new Request('http://localhost/api/goals/ms_1'),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'ms_1')
    expect(await response.json()).toMatchObject({
      data: { id: 'ms_1', name: 'Auth' },
    })
  })
  it('maps a missing goal to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/goal-not-found', message: 'Missing.' },
    })
    const response = await GET(
      new Request('http://localhost/api/goals/ms_missing'),
      { params: Promise.resolve({ goalId: 'ms_missing' }) }
    )
    expect(response.status).toBe(404)
  })
})

describe('DELETE /api/goals/[goalId]', () => {
  it('deletes an empty goal and forwards the actor user id', async () => {
    mocks.delete.mockResolvedValue({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 0,
      },
      error: null,
    })
    const response = await DELETE(
      new Request('http://localhost/api/goals/ms_1', { method: 'DELETE' }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.delete).toHaveBeenCalledWith('org_1', 'ms_1', {
      actorUserId: 'usr_1',
    })
    expect(await response.json()).toEqual({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 0,
      },
      error: null,
    })
  })

  it('returns 409 and issueCount when live issues remain on the goal', async () => {
    mocks.delete.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/goal-has-issues',
        message:
          'This Goal still has 3 live Issues. Clear their Goal first, or pass clearIssues: true to clear them and delete the Goal.',
        details: { issueCount: 3 },
      },
    })
    const response = await DELETE(
      new Request('http://localhost/api/goals/ms_1', { method: 'DELETE' }),
      context
    )
    expect(response.status).toBe(409)
    expect(await response.clone().json()).toEqual({
      data: null,
      error: {
        code: 'projects/goal-has-issues',
        message:
          'This Goal still has 3 live Issues. Clear their Goal first, or pass clearIssues: true to clear them and delete the Goal.',
        details: { issueCount: 3 },
      },
    })
    expect(await readApiResult(response)).toEqual({
      data: null,
      error: {
        code: 'projects/goal-has-issues',
        message:
          'This Goal still has 3 live Issues. Clear their Goal first, or pass clearIssues: true to clear them and delete the Goal.',
        details: { issueCount: 3 },
      },
    })
  })

  it('accepts clearIssues from the query only and ignores any request body', async () => {
    mocks.delete.mockResolvedValue({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 2,
      },
      error: null,
    })
    const response = await DELETE(
      new Request('http://localhost/api/goals/ms_1?clearIssues=true', {
        method: 'DELETE',
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(mocks.delete).toHaveBeenCalledWith('org_1', 'ms_1', {
      clearIssues: true,
      actorUserId: 'usr_1',
    })
    expect(await response.json()).toEqual({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 2,
      },
      error: null,
    })

    mocks.delete.mockClear()
    const bodyOnly = await DELETE(
      new Request('http://localhost/api/goals/ms_1', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clearIssues: true }),
      }),
      context
    )
    expect(bodyOnly.status).toBe(200)
    expect(mocks.delete).toHaveBeenCalledWith('org_1', 'ms_1', {
      actorUserId: 'usr_1',
    })

    const invalid = await DELETE(
      new Request('http://localhost/api/goals/ms_1?clearIssues=maybe', {
        method: 'DELETE',
      }),
      context
    )
    expect(invalid.status).toBe(422)
  })
})
