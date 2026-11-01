import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createPlansResource } from './plans.js'
import {
  planDryRunSchema,
  planListSchema,
  planRevisionListSchema,
  planSchema,
} from '../plans.js'

const resource = createPlansResource(
  buildRuntime({ credential: testCredential().credential })
)
const mock = vi.mocked(request)
beforeEach(() => mock.mockReset())
describe('Plan transport', () => {
  it('sends source and patches for dry-run writes and describes selected exhibits', async () => {
    await resource.create('org', 'project', {
      title: 'Plan',
      source: '# Plan',
      dryRun: true,
    })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        body: { title: 'Plan', source: '# Plan', dryRun: true },
      }),
      planDryRunSchema
    )
    const contentPatch = [{ op: 'remove' as const, blockId: 'block_1' }]
    await resource.update('org', 'project', 'plan', {
      contentPatch,
      expectedRevisionId: 'revision',
      dryRun: true,
    })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'PATCH',
        body: { contentPatch, expectedRevisionId: 'revision', dryRun: true },
      }),
      planDryRunSchema
    )
    await resource.describeExhibits('org', 'project', ['chart.pie'])
    expect(mock.mock.calls.at(-1)?.[1]).toMatchObject({
      method: 'POST',
      path: '/v1/organizations/org/projects/project/plans/-/exhibits/describe',
      body: { ids: ['chart.pie'] },
    })
  })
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
  it('forwards rich content and the concurrency token on update', async () => {
    const content = { schema: '876.richdoc', version: 1, blocks: [] }
    await resource.update('org_1', 'prj_1', 'plan/1', {
      contentFormat: 'richdoc',
      content,
      expectedRevisionId: 'wrv_9',
    })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/plans/plan%2F1',
        body: {
          contentFormat: 'richdoc',
          content,
          expectedRevisionId: 'wrv_9',
        },
        signal: undefined,
      },
      planSchema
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
  it('sends export format and exact revision as query', async () => {
    await resource.export('org_1', 'prj_1', 'plan_1', {
      format: 'self-contained-html',
      revisionId: 'planrev_3',
    })
    expect(mock.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      path: '/v1/organizations/org_1/projects/prj_1/plans/plan_1/export?format=self-contained-html&revisionId=planrev_3',
    })
  })
  it('keeps revisions on Docs and requests metadata history', async () => {
    await resource.update('org_1', 'prj_1', 'plan/1', {
      body: 'Revised',
      authorExecutionId: 'agex_1',
    })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/plans/plan%2F1',
        body: { body: 'Revised', authorExecutionId: 'agex_1' },
        signal: undefined,
      },
      planSchema
    )
    await resource.history('org_1', 'prj_1', 'plan_1', { limit: 5 })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/plans/plan_1/history?limit=5',
        signal: undefined,
      },
      planRevisionListSchema
    )
  })
})
