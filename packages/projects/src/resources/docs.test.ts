import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request', () => ({ request: vi.fn() }))

import { request } from '../request'
import { buildRuntime } from '../runtime'
import { testCredential } from '../test-credential'
import {
  docsApplyResultSchema,
  docsContextResultSchema,
  docsCoverageSchema,
  docsMergeResultSchema,
  docsPageDetailSchema,
  docsReviewDraftSchema,
  docsSearchResultListSchema,
} from '../types/docs'
import { createDocsResource } from './docs'

describe('docs resource', () => {
  it('reads and saves project-owned Docs archetypes', async () => {
    await resource.projectConfig('org_1', 'prj_1')
    await resource.updateProjectConfig('org_1', 'prj_1', {
      archetypes: ['api-first', 'sdk'],
    })
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/project-config',
      }),
      expect.anything()
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({
        method: 'PUT',
        path: '/v1/organizations/org_1/projects/prj_1/docs/project-config',
        body: { archetypes: ['api-first', 'sdk'] },
      }),
      expect.anything()
    )
  })
  const resource = createDocsResource(
    buildRuntime({ credential: testCredential().credential })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('posts apply input to the docs apply route', async () => {
    await resource.apply('org_1', 'prj_1', {
      operation: 'attest',
      runId: 'run_1',
      obligationId: 'dobl_1',
      sectionKeys: [],
      reason: 'No change needed.',
      sourceRevision: 'sha2',
      actor: { kind: 'execution', id: 'exe_1' },
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/apply',
        body: {
          operation: 'attest',
          runId: 'run_1',
          obligationId: 'dobl_1',
          sectionKeys: [],
          reason: 'No change needed.',
          sourceRevision: 'sha2',
          actor: { kind: 'execution', id: 'exe_1' },
        },
        signal: undefined,
      },
      docsApplyResultSchema
    )
  })

  it('reads project coverage from the docs coverage route', async () => {
    await resource.coverage('org_1', 'prj_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/coverage',
        signal: undefined,
      },
      docsCoverageSchema
    )
  })

  it('reads nav pages, page detail, revisions, review drafts, and search', async () => {
    await resource.pages('org_1', 'prj_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages',
        signal: undefined,
      },
      expect.anything()
    )
    await resource.pageByKey('org_1', 'prj_1', 'live/overview')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/by-key?key=live%2Foverview',
        signal: undefined,
      },
      docsPageDetailSchema
    )
    await resource.revisions('org_1', 'prj_1', 'dpg_1', { limit: 10 })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/dpg_1/revisions?limit=10',
        signal: undefined,
      },
      expect.anything()
    )
    await resource.reviewDraft('org_1', 'prj_1', 'dpg_1', 'run_1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/dpg_1/review?runId=run_1',
        signal: undefined,
      },
      docsReviewDraftSchema
    )
    await resource.search('org_1', 'prj_1', 'presence')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/search?q=presence',
        signal: undefined,
      },
      docsSearchResultListSchema
    )
  })

  it('posts merge input to the merge-reconcile route', async () => {
    await resource.merge('org_1', 'prj_1', {
      runId: 'run_1',
      baseRevision: 'base',
      mergeRevision: 'merge',
      contracts: [],
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/merge-reconcile',
        body: {
          runId: 'run_1',
          baseRevision: 'base',
          mergeRevision: 'merge',
          contracts: [],
        },
        signal: undefined,
      },
      docsMergeResultSchema
    )
  })

  it('posts context input to the docs context route', async () => {
    const controller = new AbortController()
    await resource.context(
      'org_1',
      'prj_1',
      { changedPaths: ['apps/live/presence.ts'], runId: 'run_1' },
      { signal: controller.signal }
    )
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/context',
        body: {
          changedPaths: ['apps/live/presence.ts'],
          runId: 'run_1',
        },
        signal: controller.signal,
      },
      docsContextResultSchema
    )
  })

  it('rejects oversized paths before dispatch', () => {
    expect(() =>
      resource.context('org_1', 'prj_1', {
        changedPaths: ['x'.repeat(1025)],
      })
    ).toThrow()
    expect(requestMock).not.toHaveBeenCalled()
  })
})

describe('documentation unit resource', () => {
  const resource = createDocsResource(
    buildRuntime({ credential: testCredential().credential })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('checks coverage through the organization-scoped docs route', async () => {
    await resource.checkUnits('org_1', 'prj_1', {
      paths: [{ path: 'src/thing.ts', hash: 'abc' }],
    })
    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/check',
        body: { paths: [{ path: 'src/thing.ts', hash: 'abc' }] },
      }),
      expect.anything()
    )
  })
  it('writes bounded units through the same docs resource', async () => {
    const body = {
      batchId: 'b',
      units: [
        {
          unitKey: 'module:./thing',
          kind: 'module' as const,
          title: 'Thing',
          summary: 'Thing',
          fields: {},
          sections: [{ heading: 'Purpose', markdown: 'Thing.' }],
          sources: [{ path: 'thing.ts' }],
          confidence: 'observed' as const,
        },
      ],
    }
    await resource.writeUnits('org_1', 'prj_1', body)
    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/units',
        body,
      }),
      expect.anything()
    )
  })
})
