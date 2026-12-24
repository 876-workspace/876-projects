import { describe, expect, it } from 'vitest'

import { formatEntityReference } from './docs-reference-format.js'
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
})
