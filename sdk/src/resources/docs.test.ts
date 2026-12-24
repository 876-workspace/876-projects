import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  docsBulkPagesResultSchema,
  docsPageDetailSchema,
} from '../types/docs.js'
import { docsSetMenuSchema } from '../types/docs-catalog.js'
import { createDocsResource } from './docs.js'
import { docsGapsResponseSchema } from '../types/docs-progressive.js'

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
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())
})

describe('documentation unit resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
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
})

describe('docs catalog resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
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
})

describe('docs policy resource', () => {
  const resource = createDocsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  beforeEach(() => vi.mocked(request).mockReset())
  it('refuses a project policy value outside the enum before sending', () => {
    expect(() =>
      resource.policy.update('org_1', 'prj_1', {
        enforcement: 'lenient' as never,
      })
    ).toThrow()
  })
})
