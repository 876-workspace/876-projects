import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { cycleListSchema, cycleSchema } from '../types.js'
import { createTeamCyclesResource } from './team-cycles.js'

describe('Team cycles resource', () => {
  const resource = createTeamCyclesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)
  beforeEach(() => requestMock.mockReset())
  const base = '/v1/organizations/org%201/teams/team%2F1'
  const actor = { 'x-actor-membership-id': 'm1' }
  const settings = {
    enabled: true,
    durationWeeks: 2,
    cooldownWeeks: 0,
    startWeekday: 1,
    timezone: 'UTC',
    upcomingCount: 2,
    autoAddActiveIssues: false,
    rollover: true,
  }

  it('reads and writes settings with the acting membership', async () => {
    await resource.getSettings('org 1', 'team/1', { actorMembershipId: 'm1' })
    await resource.putSettings('org 1', 'team/1', settings)
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      { method: 'GET', path: `${base}/cycle-settings`, signal: undefined, headers: actor },
      expect.anything()
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'PUT',
        path: `${base}/cycle-settings`,
        body: settings,
        signal: undefined,
        headers: undefined,
      },
      expect.anything()
    )
  })

  it('lists by team and reads the current cycle', async () => {
    await resource.list('org 1', 'team/1', { status: 'active' }, { actorMembershipId: 'm1' })
    await resource.current('org 1', 'team/1')
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      { method: 'GET', path: `${base}/cycles?status=active`, signal: undefined, headers: actor },
      cycleListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      { method: 'GET', path: `${base}/cycles/current`, signal: undefined, headers: undefined },
      cycleSchema
    )
  })
})
