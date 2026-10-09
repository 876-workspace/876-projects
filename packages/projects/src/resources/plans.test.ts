import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request', () => ({ request: vi.fn() }))
import { request } from '../request'
import { buildRuntime } from '../runtime'
import { testCredential } from '../test-credential'
import { createPlansResource } from './plans'
import { planListSchema, planRevisionListSchema, planSchema } from '../plans'

const resource = createPlansResource(buildRuntime({ credential: testCredential().credential }))
const mock = vi.mocked(request)
beforeEach(() => mock.mockReset())
describe('Plan transport', () => {
  it('encodes scope and sends bounded Phase filters', async () => {
    await resource.list('org 1', 'prj/1', { limit: 5, phaseId: 'ms_1', status: 'active', starting_after: 'wpg_0' })
    expect(mock).toHaveBeenCalledWith(expect.anything(), { method: 'GET', path: '/v1/organizations/org%201/projects/prj%2F1/plans?status=active&phaseId=ms_1&limit=5&starting_after=wpg_0', signal: undefined }, planListSchema)
  })
  it('keeps revisions on Wiki and requests metadata history', async () => {
    await resource.update('org_1', 'prj_1', 'plan/1', { body: 'Revised', authorExecutionId: 'agex_1' })
    expect(mock).toHaveBeenLastCalledWith(expect.anything(), { method: 'PATCH', path: '/v1/organizations/org_1/projects/prj_1/plans/plan%2F1', body: { body: 'Revised', authorExecutionId: 'agex_1' }, signal: undefined }, planSchema)
    await resource.history('org_1', 'prj_1', 'wpg_1', { limit: 5 })
    expect(mock).toHaveBeenLastCalledWith(expect.anything(), { method: 'GET', path: '/v1/organizations/org_1/projects/prj_1/plans/wpg_1/history?limit=5', signal: undefined }, planRevisionListSchema)
  })
})
