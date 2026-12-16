import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
  assignIssues: vi.fn(),
  unassignIssue: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { update: mocks.update, retrieve: mocks.retrieve },
    cycles: {
      assignIssues: mocks.assignIssues,
      unassignIssue: mocks.unassignIssue,
    },
  },
}))

const { GET, PATCH } = await import('./route.js')

function request(body: unknown) {
  return new NextRequest('http://localhost/api/issues/CONSOLE-12', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const context = { params: Promise.resolve({ issueRef: 'CONSOLE-12' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.update.mockResolvedValue({
    data: { object: 'projects.issue', id: 'issue_1', identifier: 'CONSOLE-12' },
    error: null,
  })
  mocks.retrieve.mockResolvedValue({
    data: {
      object: 'projects.issue',
      id: 'issue_1',
      identifier: 'CONSOLE-12',
      cycleId: 'cyc_1',
    },
    error: null,
  })
  mocks.assignIssues.mockResolvedValue({
    data: { object: 'cycle', id: 'cyc_1' },
    error: null,
  })
  mocks.unassignIssue.mockResolvedValue({
    data: { object: 'cycle', id: 'cyc_9' },
    error: null,
  })
})

describe('PATCH /api/issues/:issueRef', () => {
  it('requires issue edit access before touching the service', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response('{"error":"Forbidden."}', { status: 403 }),
    })

    const response = await PATCH(request({ title: 'Updated' }), context)

    expect(response.status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('returns a stale revision as 409 with the Projects error code', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-revision-conflict',
        message: 'The issue changed since it was read.',
      },
    })

    const response = await PATCH(
      request({ priority: 'high', expectedRevision: 2 }),
      context
    )

    expect(response.status).toBe(409)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'CONSOLE-12',
      expect.objectContaining({ priority: 'high', expectedRevision: 2 })
    )
    await expect(response.json()).resolves.toMatchObject({
      data: null,
      error: { code: 'projects/issue-revision-conflict' },
    })
  })

  it('passes the confirmation mode on and returns open predecessors with an unconfirmed start', async () => {
    const dependencyWarning = {
      transition: 'start',
      predecessorsByType: {
        'start-to-start': [
          {
            id: 'issue_0',
            identifier: 'CONSOLE-11',
            title: 'Design the table',
            status: 'todo',
            satisfiedWhen: 'completed',
            waitingFor: 'start',
          },
        ],
      },
    }
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-dependency-order-unconfirmed',
        message: 'Confirm starting ahead of open predecessors.',
        details: { dependencyWarning, internal: 'kept back' },
      },
    })

    const response = await PATCH(
      request({ status: 'in_progress', dependencyOrder: 'ask' }),
      context
    )

    expect(response.status).toBe(409)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'CONSOLE-12',
      expect.objectContaining({ dependencyOrder: 'ask' })
    )
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'projects/issue-dependency-order-unconfirmed',
        details: { dependencyWarning },
      },
    })
    expect(
      (await PATCH(request({ status: 'done', dependencyOrder: 'later' }), context))
        .status
    ).toBe(422)
  })

  it('rejects empty and unknown-field updates', async () => {
    const emptyResponse = await PATCH(request({}), context)
    const unknownResponse = await PATCH(
      request({ title: 'Updated', nope: true }),
      context
    )

    expect(emptyResponse.status).toBe(422)
    expect(unknownResponse.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects a caller-supplied creator identity', async () => {
    const response = await PATCH(
      request({ title: 'Updated', creatorUserId: 'user_other' }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('updates through the owning client and injects the acting user', async () => {
    const response = await PATCH(
      request({
        title: 'Updated issue',
        status: 'ready-for-qa',
        goalId: null,
        assigneeUserId: 'user_2',
        estimate: 5,
        labelIds: ['label_1'],
        customFields: [{ fieldId: 'field_1', value: 'production' }],
      }),
      context
    )

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'issues',
      permission: 'issues.edit',
    })
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      title: 'Updated issue',
      status: 'ready-for-qa',
      goalId: null,
      assigneeUserId: 'user_2',
      estimate: 5,
      labelIds: ['label_1'],
      customFields: [{ fieldId: 'field_1', value: 'production' }],
      actorUserId: 'user_1',
    })
    expect(response.status).toBe(200)
  })

  it('returns issue-not-found as 404', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-not-found',
        message: 'The issue could not be found.',
      },
    })

    const response = await PATCH(request({ title: 'Updated issue' }), context)

    expect(response.status).toBe(404)
  })

  it('forwards progress to the owning API and rejects out-of-range values', async () => {
    await PATCH(
      request({ percentComplete: 0, plannedDurationMinutes: 45 }),
      context
    )
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
      'org_1',
      'CONSOLE-12',
      {
        percentComplete: 0,
        plannedDurationMinutes: 45,
        actorUserId: 'user_1',
      }
    )
    expect(
      (await PATCH(request({ percentComplete: 101 }), context)).status
    ).toBe(422)
    expect(
      (await PATCH(request({ percentComplete: 0.5 }), context)).status
    ).toBe(422)
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('passes a task list move straight to the owning update', async () => {
    await PATCH(request({ taskListId: 'tl_1' }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      taskListId: 'tl_1',
      actorUserId: 'user_1',
    })
  })

  it('passes a cycle move straight to the owning update', async () => {
    await PATCH(request({ cycleId: 'cyc_1' }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      cycleId: 'cyc_1',
      actorUserId: 'user_1',
    })
    expect(mocks.assignIssues).not.toHaveBeenCalled()
    expect(mocks.unassignIssue).not.toHaveBeenCalled()
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('passes a cleared cycle straight to the owning update', async () => {
    await PATCH(request({ cycleId: null }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      cycleId: null,
      actorUserId: 'user_1',
    })
    expect(mocks.assignIssues).not.toHaveBeenCalled()
    expect(mocks.unassignIssue).not.toHaveBeenCalled()
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('passes a work kind set or clear straight to the owning update', async () => {
    await PATCH(request({ workKind: 'security' }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      workKind: 'security',
      actorUserId: 'user_1',
    })

    mocks.update.mockClear()
    await PATCH(request({ workKind: null }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      workKind: null,
      actorUserId: 'user_1',
    })
  })

  it('passes a summary set or clear straight to the owning update', async () => {
    const response = await PATCH(
      request({ title: 'Crash on save', summary: 'Saving fails.' }),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      title: 'Crash on save',
      summary: 'Saving fails.',
      actorUserId: 'user_1',
    })

    mocks.update.mockClear()
    await PATCH(request({ summary: null }), context)

    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      summary: null,
      actorUserId: 'user_1',
    })
  })

  it('updates the Goal and summary together without dropping either field', async () => {
    const response = await PATCH(request({ goalId: 'goal_1', summary: null }), context)
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_1', 'CONSOLE-12', {
      goalId: 'goal_1', summary: null, actorUserId: 'user_1',
    })
  })

  it('rejects a summary longer than the owning service allows', async () => {
    const response = await PATCH(request({ summary: 'x'.repeat(281) }), context)

    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects an unknown work kind', async () => {
    const response = await PATCH(
      request({ workKind: 'something-new' }),
      context
    )

    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

describe('GET /api/issues/[issueRef]', () => {
  it('retrieves the issue without a body', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/issues/CONSOLE-12'),
      context
    )

    expect(response.status).toBe(200)
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'CONSOLE-12')
    expect(await response.json()).toMatchObject({
      data: { id: 'issue_1', identifier: 'CONSOLE-12' },
    })
  })

  it('maps a missing issue to 404', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'Missing.' },
    })
    const response = await GET(
      new NextRequest('http://localhost/api/issues/MISSING-1'),
      { params: Promise.resolve({ issueRef: 'MISSING-1' }) }
    )

    expect(response.status).toBe(404)
  })
})
