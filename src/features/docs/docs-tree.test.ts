import { describe, expect, it } from 'vitest'

import type { DocsNavPage } from '@876/projects/contracts'

import {
  buildDocsTree,
  docsKeyByEntity,
  docsPageHref,
  docsPrevNext,
  flattenDocsTree,
} from './docs-tree.js'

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
  it('nests children under parents and sorts by order then key', () => {
    const tree = buildDocsTree([
      page({ id: 'b', navigationOrder: 2 }),
      page({ id: 'a', navigationOrder: 1 }),
      page({ id: 'a-child', parentPageId: 'a' }),
      page({ id: 'orphan', parentPageId: 'missing' }),
    ])
    expect(tree.map((node) => node.page.id)).toEqual(['a', 'b', 'orphan'])
    expect(tree[0]!.children.map((node) => node.page.id)).toEqual(['a-child'])
    expect(flattenDocsTree(tree).map((entry) => entry.id)).toEqual([
      'a',
      'a-child',
      'b',
      'orphan',
    ])
  })

  it('resolves previous and next in depth-first order', () => {
    const pages = [
      page({ id: 'a', navigationOrder: 1 }),
      page({ id: 'a-child', parentPageId: 'a' }),
      page({ id: 'b', navigationOrder: 2 }),
    ]
    expect(docsPrevNext(pages, 'a')).toEqual({
      prev: null,
      next: expect.objectContaining({ id: 'a-child' }),
    })
    expect(docsPrevNext(pages, 'b')).toEqual({
      prev: expect.objectContaining({ id: 'a-child' }),
      next: null,
    })
    expect(docsPrevNext(pages, 'missing')).toEqual({
      prev: null,
      next: null,
    })
  })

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

  it('keeps every page reachable when parent links contain a cycle', () => {
    const pages = [
      page({ id: 'a', parentPageId: 'b' }),
      page({ id: 'b', parentPageId: 'a' }),
      page({ id: 'child', parentPageId: 'a' }),
      page({ id: 'self', parentPageId: 'self' }),
      page({ id: 'normal' }),
    ]
    const visible = flattenDocsTree(buildDocsTree(pages))
    expect(visible.map((entry) => entry.id).sort()).toEqual(
      pages.map((entry) => entry.id).sort()
    )
    expect(new Set(visible.map((entry) => entry.id)).size).toBe(pages.length)
  })
})
