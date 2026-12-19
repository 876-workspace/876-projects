import { beforeEach, describe, expect, it, vi } from 'vitest'

const { loadContractItems, errorReference, retrieveDetail } = vi.hoisted(
  () => ({
    loadContractItems: vi.fn(),
    errorReference: vi.fn(),
    retrieveDetail: vi.fn(),
  })
)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async (id: string) =>
    id === 'org_1' ? { id: 'ten_1' } : null
  ),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async (_tenant: string, ref: string) =>
    ref === 'BILLING' ? { id: 'prj_billing' } : null
  ),
}))
vi.mock('../docs.contract-coverage.js', () => ({
  loadContractItems,
  errorReference,
}))
vi.mock('../docs.reads.js', () => ({ retrieveDetail }))

import {
  listErrorReference,
  retrieveEntityReference,
  retrieveErrorReference,
} from '../docs.reference-reads.js'

const method = {
  id: 'ent_method',
  details: {},
  entityKey: 'sdk-method:sdk/src/index.ts#subscriptions.create',
  name: 'subscriptions.create',
  kind: 'sdk-method',
  publication: 'sdk-reference',
  resource: 'subscriptions',
  state: 'current',
  pageKey: 'sdk-reference/subscriptions/create',
}
const error = {
  id: 'ent_error',
  details: {},
  entityKey: 'error:apps/api/billing/card-declined',
  name: 'billing/card-declined',
  kind: 'error',
  publication: 'error-reference',
  resource: 'billing',
  state: 'partial',
  pageKey: null,
}
const errorEntry = {
  code: 'billing/card-declined',
  domain: 'billing',
  service: 'apps/api',
  status: 402,
  category: null,
  retryable: false,
  message: 'The card was declined.',
  sdkName: null,
  annotation: null,
  state: 'partial',
  endpoints: [],
  sdkMethods: [
    {
      entityKey: method.entityKey,
      name: 'subscriptions.create',
      pageKey: method.pageKey,
    },
  ],
}
const page = { object: 'projects.docs-page-detail', page: { key: 'x' } }

beforeEach(() => {
  vi.clearAllMocks()
  loadContractItems.mockResolvedValue([method, error])
  errorReference.mockResolvedValue([errorEntry])
  retrieveDetail.mockResolvedValue({ data: page, error: null })
})

describe('reference reads (Phase 13)', () => {
  it('returns one SDK method with its bound page, read as the caller', async () => {
    const actor = { kind: 'agent', delegatedProjectId: 'prj_run' } as never
    const result = await retrieveEntityReference(
      'org_1',
      'BILLING',
      method.entityKey,
      { actor }
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.docs-entity-reference',
      entityKey: method.entityKey,
      kind: 'sdk-method',
      pageKey: method.pageKey,
      page,
      error: null,
    })
    expect(retrieveDetail).toHaveBeenCalledExactlyOnceWith(
      'org_1',
      'BILLING',
      method.pageKey,
      { actor }
    )
    expect(errorReference).not.toHaveBeenCalled()
  })

  it('drops a page the caller cannot see instead of failing', async () => {
    retrieveDetail.mockResolvedValue({
      data: null,
      error: { code: 'projects/docs-page-not-found' },
    })
    const result = await retrieveEntityReference(
      'org_1',
      'BILLING',
      method.entityKey
    )
    expect(result.data).toMatchObject({ page: null, pageKey: null })
  })

  it('returns an error entity with its reference entry and links', async () => {
    const result = await retrieveEntityReference(
      'org_1',
      'BILLING',
      error.entityKey
    )
    expect(result.data).toMatchObject({ page: null, error: errorEntry })
    expect(retrieveDetail).not.toHaveBeenCalled()
  })

  it('answers not found for an unknown entity, project or code', async () => {
    expect(
      (await retrieveEntityReference('org_1', 'BILLING', 'type:nope')).error
        ?.code
    ).toBe('projects/software-entity-not-found')
    expect(
      (await retrieveEntityReference('org_1', 'NOPE', method.entityKey)).error
        ?.code
    ).toBe('projects/project-not-found')
    expect(
      (await retrieveErrorReference('org_1', 'BILLING', 'billing/nope')).error
        ?.code
    ).toBe('projects/software-entity-not-found')
  })

  it('lists error codes and retrieves one by a code that holds a slash', async () => {
    expect((await listErrorReference('org_1', 'BILLING')).data).toEqual({
      object: 'list',
      data: [errorEntry],
    })
    expect(
      (
        await retrieveErrorReference(
          'org_1',
          'BILLING',
          'billing/card-declined'
        )
      ).data
    ).toEqual({ object: 'projects.docs-error-reference', ...errorEntry })
  })
})
