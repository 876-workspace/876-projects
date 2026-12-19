import { describe, expect, it } from 'vitest'

import {
  findReferencePublication,
  formatContractCoverage,
  formatEntityReference,
  formatErrorIndex,
  formatReferenceIndex,
  referenceIndexEntries,
} from './docs-reference-format.js'
import type { DocsEntityReference } from './types/docs-references.js'

const error = {
  code: 'storage/object-not-found',
  domain: 'storage',
  service: 'apps/api',
  status: 404,
  category: null,
  retryable: false,
  message: 'No object has that key.',
  sdkName: null,
  annotation: {
    meaning: 'The object was deleted or never written.',
    trigger: null,
    recovery: 'Check the key.',
    notes: null,
  },
  state: 'current' as const,
  endpoints: [
    {
      entityKey: 'api-endpoint:apps/api#GET /objects/:key',
      method: 'GET',
      path: '/objects/:key',
      pageKey: 'api-reference/objects/retrieve',
    },
  ],
  sdkMethods: [],
}

describe('reference formatting (Phase 13)', () => {
  it('lists a publication as titles and keys only', () => {
    const detail = {
      title: 'Storage API reference',
      kind: 'api-reference',
      pages: [
        {
          key: 'api-reference/objects',
          title: 'Objects',
          unitKey: null,
          children: [
            {
              key: 'api-reference/objects/retrieve',
              title: 'Retrieve an object',
              unitKey: 'api-endpoint:apps/api#GET /objects/:key',
              children: [],
            },
          ],
        },
      ],
    } as never
    expect(referenceIndexEntries(detail)).toEqual([
      {
        title: 'Objects',
        pageKey: 'api-reference/objects',
        entityKey: null,
        depth: 0,
      },
      {
        title: 'Retrieve an object',
        pageKey: 'api-reference/objects/retrieve',
        entityKey: 'api-endpoint:apps/api#GET /objects/:key',
        depth: 1,
      },
    ])
    expect(formatReferenceIndex(detail)).toBe(
      [
        'Storage API reference (api-reference): 2 pages.',
        '- Objects (api-reference/objects)',
        '  - Retrieve an object (api-endpoint:apps/api#GET /objects/:key)',
      ].join('\n')
    )
  })

  it('finds the publication of a reference kind', () => {
    const list = {
      object: 'list',
      data: [
        { kind: 'guides', slug: 'guides' },
        { kind: 'sdk-reference', slug: 'sdk' },
      ],
    } as never
    expect(findReferencePublication(list, 'sdk')).toMatchObject({ slug: 'sdk' })
    expect(findReferencePublication(list, 'api')).toBeNull()
  })

  it('reads one method with its signature, page text cut at the limit', () => {
    const reference = {
      object: 'projects.docs-entity-reference',
      entityKey: 'sdk-method:sdk/src/index.ts#subscriptions.create',
      name: 'subscriptions.create',
      kind: 'sdk-method',
      publication: 'sdk-reference',
      resource: 'subscriptions',
      state: 'current',
      pageKey: 'sdk-reference/subscriptions/create',
      page: {
        page: { summary: 'Starts a subscription.' },
        sections: [
          { title: 'Example', bodyMarkdown: 'x'.repeat(50) },
          { title: 'Empty', bodyMarkdown: null },
        ],
        sdk: {
          kind: 'sdk-method',
          signature: 'create(input: SubscriptionInput): Promise<Result>',
        },
        contract: null,
      },
      error: null,
    } as unknown as DocsEntityReference
    const text = formatEntityReference(reference, 20)
    expect(text).toContain(
      'subscriptions.create (sdk-method, current) in sdk-reference'
    )
    expect(text).toContain('Page: sdk-reference/subscriptions/create')
    expect(text).toContain(
      'Signature: create(input: SubscriptionInput): Promise<Result>'
    )
    expect(text).toContain('[cut at 20 characters]')
    expect(text).not.toContain('## Empty')
  })

  it('reads an error with its meaning and where it is raised', () => {
    const text = formatEntityReference({
      object: 'projects.docs-entity-reference',
      entityKey: 'error:apps/api/storage/object-not-found',
      name: error.code,
      kind: 'error',
      publication: 'error-reference',
      resource: 'storage',
      state: 'current',
      pageKey: null,
      page: null,
      error,
    })
    expect(text).toContain('No page is written for it yet.')
    expect(text).toContain('storage/object-not-found · 404 · apps/api')
    expect(text).toContain('Recovery: Check the key.')
    expect(text).toContain(
      '- GET /objects/:key (api-reference/objects/retrieve)'
    )
    expect(formatErrorIndex([error])).toBe(
      '1 error codes:\n- storage/object-not-found (404): current'
    )
  })

  it('reports coverage counts without entries', () => {
    const counts = {
      missing: 2,
      partial: 0,
      current: 5,
      outdated: 0,
      unverified: 0,
      excluded: 0,
    }
    expect(
      formatContractCoverage({
        object: 'projects.docs-contract-coverage',
        totals: counts,
        byPublication: [{ publication: 'api-reference', counts }],
        byKind: [],
        byResource: [],
        entries: [],
      } as never)
    ).toBe(
      'Contract coverage: 2 missing, 5 current.\n- api-reference: 2 missing, 5 current'
    )
  })
})
