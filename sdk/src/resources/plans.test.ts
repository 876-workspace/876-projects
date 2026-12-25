import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createPlansResource } from './plans.js'
import { planListSchema } from '../plans.js'

const resource = createPlansResource(
  buildRuntime({
    baseUrl: 'http://localhost:4030',
    credential: testCredential().credential,
  })
)
const mock = vi.mocked(request)
beforeEach(() => mock.mockReset())
describe('Plan transport', () => {
  it('encodes scope and sends bounded Goal filters', async () => {
    await resource.list('org 1', 'prj/1', {
      limit: 5,
      goalId: 'ms_1',
      status: 'active',
      q: 'body phrase',
      starting_after: 'plan_0',
    })
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/projects/prj%2F1/plans?status=active&goalId=ms_1&q=body+phrase&limit=5&starting_after=plan_0',
        signal: undefined,
      },
      planListSchema
    )
  })
  it('parses export source format and converter version', async () => {
    await resource.export('org_1', 'prj_1', 'plan_1')
    expect(mock.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      path: '/v1/organizations/org_1/projects/prj_1/plans/plan_1/export',
    })
    const schema = mock.mock.calls[0]?.[2] as unknown as {
      safeParse: (value: unknown) => { success: boolean }
    }
    expect(
      schema.safeParse({
        object: 'projects.plan-export',
        format: 'markdown',
        contentType: 'text/markdown; charset=utf-8',
        sourceFormat: 'richdoc',
        converterVersion: 'richdoc-markdown/1',
        title: 'Intent',
        body: '# Intent',
        webUrl: 'https://example.test/plans/plan_1',
        revisionId: 'planrev_1',
        exportedAt: 1700000000,
      }).success
    ).toBe(true)
    expect(
      schema.safeParse({
        object: 'projects.plan-export',
        format: 'markdown',
        title: 'Intent',
        body: '# Intent',
        webUrl: 'https://example.test/plans/plan_1',
      }).success
    ).toBe(false)
  })
})
