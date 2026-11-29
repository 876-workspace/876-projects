import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  triageCountSchema,
  triageListSchema,
  triageSnoozeResultSchema,
} from '../teams/triage.js'
import { createTeamTriageResource } from './team-triage.js'

describe('Team triage resource', () => {
  const resource = createTeamTriageResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)
  beforeEach(() => requestMock.mockReset())
  const base = '/v1/organizations/org%201/teams/team%2F1/triage'
  const actor = { 'x-actor-membership-id': 'm1' }

  it('lists and counts with the acting membership', async () => {
    await resource.list(
      'org 1',
      'team/1',
      { limit: 5 },
      { actorMembershipId: 'm1' }
    )
    await resource.count('org 1', 'team/1')
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: `${base}?limit=5`,
        signal: undefined,
        headers: actor,
      },
      triageListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/count`,
        signal: undefined,
        headers: undefined,
      },
      triageCountSchema
    )
  })

  it('posts each action to its own endpoint', async () => {
    await resource.accept('org 1', 'team/1', 'T-1', { assigneeUserId: 'u1' })
    await resource.decline('org 1', 'team/1', 'T-1', { reason: 'No' })
    await resource.duplicate('org 1', 'team/1', 'T-1', {
      canonicalIssueRef: 'T-2',
    })
    await resource.snooze('org 1', 'team/1', 'T-1', { until: 9 })
    const calls = requestMock.mock.calls.map(([, init]) => init)
    expect(calls).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: `${base}/T-1/accept`,
        body: { assigneeUserId: 'u1' },
      }),
      expect.objectContaining({
        method: 'POST',
        path: `${base}/T-1/decline`,
        body: { reason: 'No' },
      }),
      expect.objectContaining({
        method: 'POST',
        path: `${base}/T-1/duplicate`,
        body: { canonicalIssueRef: 'T-2' },
      }),
      expect.objectContaining({
        method: 'POST',
        path: `${base}/T-1/snooze`,
        body: { until: 9 },
      }),
    ])
    expect(requestMock.mock.calls[3][2]).toBe(triageSnoozeResultSchema)
  })
})
