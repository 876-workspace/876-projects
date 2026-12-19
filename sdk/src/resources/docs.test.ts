import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  docsBulkPagesResultSchema,
  docsCoverageSchema,
  docsMergeResultSchema,
  docsPageDetailSchema,
  docsPageReadRecordSchema,
  docsPageReadsSummarySchema,
  docsReviewDraftSchema,
  docsSearchResultListSchema,
} from '../types/docs.js'
import { docsCatalogSchema, docsSetMenuSchema } from '../types/docs-catalog.js'
import {
  docsPublicationDetailSchema,
  docsPublicationListSchema,
} from '../types/docs-publications.js'
import {
  docsEntityReferenceSchema,
  docsErrorReferenceDetailSchema,
  docsErrorReferenceListSchema,
} from '../types/docs-references.js'
import {
  docsEffectivePolicySchema,
  docsPolicyRecordSchema,
} from '../types/docs-policy.js'
import { createDocsResource } from './docs.js'
import {
  docsGapsResponseSchema,
  docsWhySchema,
} from '../types/docs-progressive.js'

describe('docs resource', () => {
  it('reads gaps with encoded references, pagination and the request signal', async () => {
    const signal = new AbortController().signal
    await resource.gaps(
      'org/1',
      'project/key',
      {
        entity: 'entity?name',
        limit: 3,
        startingAfter: 'cursor+/=',
      },
      { signal }
    )
    expect(requestMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/project%2Fkey/docs/gaps?entity=entity%3Fname&limit=3&startingAfter=cursor%2B%2F%3D',
        signal,
      },
      docsGapsResponseSchema
    )
  })
  it('reads gaps for a whole project without a query string', async () => {
    await resource.gaps('org', 'project')
    expect(requestMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org/projects/project/docs/gaps',
        signal: undefined,
      },
      docsGapsResponseSchema
    )
  })
  it.each([true, false, undefined])(
    'passes the pending option %s on page reads',
    async (includePending) => {
      const signal = new AbortController().signal
      await resource.page('org/1', 'project/key', 'page/key', {
        includePending,
        signal,
      })
      const query =
        includePending === undefined ? '' : `?includePending=${includePending}`
      expect(requestMock).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        {
          method: 'GET',
          path: `/v1/organizations/org%2F1/projects/project%2Fkey/docs/pages/page%2Fkey${query}`,
          signal,
        },
        docsPageDetailSchema
      )
    }
  )
  it('opts in to pending content on reads by key', async () => {
    const signal = new AbortController().signal
    await resource.pageByKey('org', 'project', 'page/key', {
      includePending: true,
      signal,
    })
    expect(requestMock).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org/projects/project/docs/pages/by-key?key=page%2Fkey&includePending=true',
        signal,
      },
      docsPageDetailSchema
    )
  })
  it('approves an encoded page reference and forwards the request signal', async () => {
    const signal = new AbortController().signal
    await resource.approve('org/1', 'project/key', 'page/key', { signal })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%2F1/projects/project%2Fkey/docs/pages/page%2Fkey/approve',
        signal,
      },
      docsPageDetailSchema
    )
  })
  it('reads why with encoded project and entity references', async () => {
    await resource.why('org/1', 'project/name', 'entity?name')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/project%2Fname/docs/why?entity=entity%3Fname',
        signal: undefined,
      },
      docsWhySchema
    )
  })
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
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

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
})

describe('documentation unit resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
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
  it('stores discovered contracts through the docs contracts route', async () => {
    const body = {
      commit: 'abc',
      containers: ['sdk'],
      entities: [
        {
          key: 'sdk-method:sdk/issues.list',
          kind: 'sdk-method' as const,
          name: 'issues.list',
          adapter: 'typescript-sdk',
          container: 'sdk',
          symbol: { path: 'sdk/src/resources/issues.ts', name: 'list' },
          fingerprint: 'fp1:a',
          relations: [
            {
              type: 'implements' as const,
              toKey: 'endpoint:api/GET /v1/issues',
            },
          ],
        },
      ],
    }
    await resource.upsertContracts('org_1', 'prj_1', body)
    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/docs/contracts',
        body,
      }),
      expect.anything()
    )
    expect(() =>
      resource.upsertContracts('org_1', 'prj_1', {
        commit: 'abc',
        entities: [{ ...body.entities[0]!, kind: 'module' as never }],
      })
    ).toThrow()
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

describe('docs catalog resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('reads the catalog of a Project', async () => {
    const signal = new AbortController().signal
    await resource.catalog('org/1', 'prj_1', { signal })
    expect(request).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/prj_1/docs/catalog',
        signal,
      },
      docsCatalogSchema
    )
  })
  it('reads the menu of a doc set with and without a product', async () => {
    await resource.setMenu('org_1', 'prj_1', 'api-reference', {
      product: 'projects-api',
    })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/catalog/sets/api-reference?product=projects-api',
        signal: undefined,
      },
      docsSetMenuSchema
    )
    await resource.setMenu('org_1', 'prj_1', 'guides')
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/catalog/sets/guides',
        signal: undefined,
      },
      docsSetMenuSchema
    )
  })
})

describe('docs bulk archive, restore and delete resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())

  it('posts archivePages and restorePages to the Phase 3a endpoints', async () => {
    const signal = new AbortController().signal
    await resource.archivePages(
      'org/1',
      'project/key',
      { pageIds: ['dpg_1', 'dpg_2'] },
      { signal }
    )
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%2F1/projects/project%2Fkey/docs/pages/archive',
        body: { pageIds: ['dpg_1', 'dpg_2'] },
        signal,
      },
      docsBulkPagesResultSchema
    )

    await resource.restorePages('org_1', 'PROJ', { pageIds: ['dpg_1'] })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/PROJ/docs/pages/restore',
        body: { pageIds: ['dpg_1'] },
        signal: undefined,
      },
      docsBulkPagesResultSchema
    )
  })

  it('posts deletePages with confirm: true and rejects missing or false confirm', async () => {
    await resource.deletePages('org_1', 'PROJ', {
      pageIds: ['dpg_1'],
      confirm: true,
    })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/PROJ/docs/pages/delete',
        body: { pageIds: ['dpg_1'], confirm: true },
        signal: undefined,
      },
      docsBulkPagesResultSchema
    )

    expect(() =>
      resource.deletePages('org_1', 'PROJ', {
        pageIds: ['dpg_1'],
      } as never)
    ).toThrow()
    expect(() =>
      resource.deletePages('org_1', 'PROJ', {
        pageIds: ['dpg_1'],
        confirm: false,
      } as never)
    ).toThrow()
    expect(() =>
      resource.archivePages('org_1', 'PROJ', {
        pageIds: Array.from({ length: 101 }, (_, i) => `dpg_${i}`),
      })
    ).toThrow()
  })

  it('records page reads and fetches page-read analytics summaries', async () => {
    const signal = new AbortController().signal
    await resource.recordPageRead('org/1', 'project/key', 'page/ref', {
      signal,
    })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%2F1/projects/project%2Fkey/docs/pages/page%2Fref/reads',
        signal,
      },
      docsPageReadRecordSchema
    )

    await resource.pageReads(
      'org/1',
      'project/key',
      { days: 60, pageRef: 'module/invoices' },
      { signal }
    )
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/project%2Fkey/docs/page-reads?days=60&pageRef=module%2Finvoices',
        signal,
      },
      docsPageReadsSummarySchema
    )
  })
})

describe('docs publications resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('lists the publications of a Project', async () => {
    const signal = new AbortController().signal
    await resource.publications.list('org/1', 'prj_1', { signal })
    expect(request).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/prj_1/docs/publications',
        signal,
      },
      docsPublicationListSchema
    )
  })
  it('retrieves one publication by an encoded id or slug', async () => {
    await resource.publications.retrieve('org_1', 'prj_1', 'sdk-reference/x')
    expect(request).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/publications/sdk-reference%2Fx',
        signal: undefined,
      },
      docsPublicationDetailSchema
    )
  })
})

describe('docs reference reads', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('retrieves one contract by an encoded entity key', async () => {
    const signal = new AbortController().signal
    await resource.entities.retrieve(
      'org_1',
      'BILLING',
      'sdk-method:sdk/src/index.ts#subscriptions.create',
      { signal }
    )
    expect(request).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/BILLING/docs/entities/by-key?key=sdk-method%3Asdk%2Fsrc%2Findex.ts%23subscriptions.create',
        signal,
      },
      docsEntityReferenceSchema
    )
  })
  it('lists error codes and retrieves one by a code that holds a slash', async () => {
    await resource.errors.list('org_1', 'STORAGE')
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/STORAGE/docs/errors',
        signal: undefined,
      },
      docsErrorReferenceListSchema
    )
    await resource.errors.retrieve(
      'org_1',
      'STORAGE',
      'storage/object-not-found'
    )
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/STORAGE/docs/errors/by-code?code=storage%2Fobject-not-found',
        signal: undefined,
      },
      docsErrorReferenceDetailSchema
    )
  })
})

describe('docs policy resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('reads and writes the organization and project policy', async () => {
    await resource.policy.retrieveOrganization('org/1')
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/docs/policy',
        signal: undefined,
      },
      docsPolicyRecordSchema
    )
    await resource.policy.updateOrganization('org_1', {
      floor: {
        enforcement: 'required',
        scope: 'contracts',
        allowDisabled: false,
      },
    })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PUT',
        path: '/v1/organizations/org_1/docs/policy',
        body: {
          floor: {
            enforcement: 'required',
            scope: 'contracts',
            allowDisabled: false,
          },
        },
        signal: undefined,
      },
      docsPolicyRecordSchema
    )
    await resource.policy.update('org_1', 'prj_1', { enforcement: 'strict' })
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PUT',
        path: '/v1/organizations/org_1/projects/prj_1/docs/policy',
        body: { enforcement: 'strict' },
        signal: undefined,
      },
      docsPolicyRecordSchema
    )
    await resource.policy.effective('org_1', 'prj_1')
    expect(request).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/policy/effective',
        signal: undefined,
      },
      docsEffectivePolicySchema
    )
  })
  it('refuses a project policy value outside the enum before sending', () => {
    expect(() =>
      resource.policy.update('org_1', 'prj_1', {
        enforcement: 'lenient' as never,
      })
    ).toThrow()
  })
})
