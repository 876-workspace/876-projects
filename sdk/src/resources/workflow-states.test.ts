import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  archivedTeamWorkflowStateSchema,
  deletedSchema,
  workflowStateListSchema,
  workflowStateSchema,
} from '../types.js'
import { createWorkflowStatesResource } from './workflow-states.js'

import { testCredential } from '../test-credential.js'

describe('workflow states resource', () => {
  const resource = createWorkflowStatesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('uses the workflow state endpoints and schemas', async () => {
    const input = {
      key: 'todo',
      name: 'To do',
      category: 'unstarted' as const,
      color: '#64748b',
    }
    await resource.list('org 1')
    await resource.create('org 1', input)
    await resource.retrieve('org 1', 'wfs/1')
    await resource.update('org 1', 'wfs/1', { category: 'started' })
    await resource.delete('org 1', 'wfs/1')

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/workflow-states',
        signal: undefined,
      },
      workflowStateListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/workflow-states',
        body: input,
        signal: undefined,
      },
      workflowStateSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/workflow-states/wfs%2F1',
        signal: undefined,
      },
      workflowStateSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      4,
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org%201/workflow-states/wfs%2F1',
        body: { category: 'started' },
        signal: undefined,
      },
      workflowStateSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      5,
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/workflow-states/wfs%2F1',
        signal: undefined,
      },
      deletedSchema
    )
  })

  it('sends the complete order to the workspace reorder endpoint', async () => {
    await resource.reorder('org 1', ['second', 'first'])
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/workflow-states/reorder',
        body: { stateIds: ['second', 'first'] },
        signal: undefined,
      },
      workflowStateListSchema
    )
  })

  it('passes request errors through unchanged', async () => {
    const error = { code: 'projects/tenant-not-found', message: 'Missing.' }
    requestMock.mockResolvedValueOnce({ data: null, error })
    await expect(resource.list('org_1')).resolves.toEqual({ data: null, error })
  })

  it('filters workflow states by Team', async () => {
    await resource.list('org_1', { teamId: 'team /1' })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/workflow-states?teamId=team+%2F1',
        signal: undefined,
      },
      workflowStateListSchema
    )
  })

  it('uses the Team workflow endpoints and schemas', async () => {
    await resource.listTeamStates('org 1', 'team/1')
    await resource.customizeTeam('org 1', 'team/1')
    await resource.createTeamState('org 1', 'team/1', {
      key: 'review', name: 'Review', category: 'started', color: '#fff',
    })
    await resource.updateTeamState('org 1', 'team/1', 'wfs/1', { name: 'QA' })
    await resource.reorderTeamStates('org 1', 'team/1', ['b', 'a'])
    await resource.archiveTeamState('org 1', 'team/1', 'wfs/1', {
      replacementStateId: 'wfs_2',
    })
    const base = '/v1/organizations/org%201/teams/team%2F1/workflow-states'
    const calls = requestMock.mock.calls.map((call) => [
      (call[1] as { method: string }).method,
      (call[1] as { path: string }).path,
      (call[1] as { body?: unknown }).body,
    ])
    expect(calls).toEqual([
      ['GET', base, undefined],
      ['POST', `${base}/customize`, undefined],
      ['POST', base, { key: 'review', name: 'Review', category: 'started', color: '#fff' }],
      ['PATCH', `${base}/wfs%2F1`, { name: 'QA' }],
      ['POST', `${base}/reorder`, { stateIds: ['b', 'a'] }],
      ['POST', `${base}/wfs%2F1/archive`, { replacementStateId: 'wfs_2' }],
    ])
    expect(requestMock.mock.calls[5][2]).toBe(archivedTeamWorkflowStateSchema)
  })

  it('sends the actor Membership header on every Team workflow call', async () => {
    requestMock.mockClear()
    const opts = { actorMembershipId: 'm1' }
    await resource.listTeamStates('o', 't', opts)
    await resource.customizeTeam('o', 't', opts)
    await resource.createTeamState('o', 't', { key: 'k', name: 'K', category: 'started', color: '#fff' }, opts)
    await resource.updateTeamState('o', 't', 's', { name: 'Q' }, opts)
    await resource.reorderTeamStates('o', 't', ['a'], opts)
    await resource.archiveTeamState('o', 't', 's', {}, opts)
    for (const call of requestMock.mock.calls) {
      expect((call[1] as { headers?: unknown }).headers).toEqual({ 'x-actor-membership-id': 'm1' })
    }
    expect(requestMock.mock.calls).toHaveLength(6)
    requestMock.mockClear()
    await resource.listTeamStates('o', 't')
    expect((requestMock.mock.calls[0][1] as { headers?: unknown }).headers).toBeUndefined()
  })
})
