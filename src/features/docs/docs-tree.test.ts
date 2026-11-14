import { describe, expect, it } from 'vitest'

import type { DocsNavPage } from '@876/projects/contracts'

import { docsKeyByEntity, docsPageHref } from './docs-tree.js'

function page(overrides: Partial<DocsNavPage> & { id: string }): DocsNavPage {
  return {
    key: overrides.id,
    title: overrides.id,
    summary: null,
    mode: 'overview',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: null,
    ...overrides,
  }
}

describe('docs tree', () => {
  it('encodes slash-separated keys segment by segment', () => {
    expect(docsPageHref('/projects/p/docs', 'live/overview')).toBe(
      '/projects/p/docs/live/overview'
    )
    expect(docsPageHref('/projects/p/docs', 'a b/c')).toBe(
      '/projects/p/docs/a%20b/c'
    )
  })

  it('links an entity to its published reader overview when one is available', () => {
    const keys = docsKeyByEntity([
      page({
        id: 'api-reference',
        key: 'api/reference',
        entityId: 'entity-api',
        mode: 'reference',
        navigationOrder: 1,
      }),
      page({
        id: 'api-overview',
        key: 'api/overview',
        entityId: 'entity-api',
        mode: 'overview',
        navigationOrder: 5,
      }),
      page({ id: 'conceptual', entityId: null }),
    ])
    expect(keys.get('entity-api')).toBe('api/overview')
    expect(keys.has('conceptual')).toBe(false)
    expect(keys.has('missing')).toBe(false)
  })
})
