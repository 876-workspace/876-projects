import { describe, expect, it } from 'vitest'

import {
  docsCatalogSchema,
  docsPagePlacementSchema,
  docsSetKeySchema,
  docsSetMenuSchema,
} from './docs-catalog.js'

describe('docs catalog contracts', () => {
  it('accepts a catalog with products and project sets', () => {
    const set = {
      key: 'knowledge-base',
      label: 'Knowledge base',
      pageCount: 2,
      reference: false,
    }
    expect(
      docsCatalogSchema.parse({
        object: 'projects.docs-catalog',
        project: {
          id: 'prj_1',
          key: 'PROJ',
          name: 'Projects',
          description: null,
        },
        products: [
          {
            entityId: 'ent_1',
            key: 'projects-api',
            name: 'Projects API',
            kind: 'service',
            summary: null,
            overviewPageKey: null,
            sets: [set],
          },
        ],
        projectSets: [set],
        projectOverviewPageKey: 'docs-home',
      }).products
    ).toHaveLength(1)
  })
  it('rejects an unknown doc set key and a product kind that is not a product', () => {
    expect(docsSetKeySchema.safeParse('internals').success).toBe(true)
    expect(docsSetKeySchema.safeParse('wiki').success).toBe(false)
    expect(
      docsCatalogSchema.safeParse({
        object: 'projects.docs-catalog',
        project: { id: 'p', key: 'P', name: 'P', description: null },
        products: [
          {
            entityId: 'e',
            key: 'k',
            name: 'n',
            kind: 'module',
            summary: null,
            overviewPageKey: null,
            sets: [],
          },
        ],
        projectSets: [],
        projectOverviewPageKey: null,
      }).success
    ).toBe(false)
  })
  it('accepts a set menu and a null or filled placement', () => {
    expect(
      docsSetMenuSchema.parse({
        object: 'projects.docs-set',
        product: null,
        set: { key: 'guides', label: 'Guides', reference: false },
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [
              {
                pageId: 'dp_1',
                pageKey: 'start',
                title: 'Start',
                summary: null,
                anchor: null,
                operation: null,
                method: null,
                depth: 0,
              },
            ],
          },
        ],
      }).groups[0]?.items[0]?.pageKey
    ).toBe('start')
    expect(docsPagePlacementSchema.parse(null)).toBeNull()
    expect(
      docsPagePlacementSchema.parse({
        product: { entityId: 'e', key: 'k', name: 'n' },
        set: { key: 'guides', label: 'Guides', reference: false },
      })?.set.key
    ).toBe('guides')
  })
  it('accepts the Stripe-style menu fields and an older menu without them (D06, D07)', () => {
    const base = {
      object: 'projects.docs-set',
      product: null,
      set: { key: 'api-reference', label: 'API reference', reference: true },
    }
    const entry = {
      pageId: 'pg',
      pageKey: 'k',
      title: 'GET /api/delivery/fleet',
      summary: null,
      anchor: 'op-get-api-delivery-fleet',
      operation: 'retrieve',
      method: 'GET',
      depth: 0,
    }
    const parsed = docsSetMenuSchema.parse({
      ...base,
      groups: [
        {
          key: 'invoices',
          title: 'Invoices',
          category: 'Billing',
          items: [
            {
              ...entry,
              label: 'Retrieve the delivery fleet',
              audience: 'internal',
              review: 'audience',
            },
          ],
        },
      ],
    })
    expect(parsed.groups[0]?.items[0]?.label).toBe(
      'Retrieve the delivery fleet'
    )
    expect(
      docsSetMenuSchema.safeParse({
        ...base,
        groups: [{ key: 'g', title: 'G', items: [entry] }],
      }).success
    ).toBe(true)
    expect(
      docsSetMenuSchema.safeParse({
        ...base,
        groups: [
          { key: 'g', title: 'G', items: [{ ...entry, audience: 'everyone' }] },
        ],
      }).success
    ).toBe(false)
  })
  it('accepts optional nullable ISO archivedAt on set menu items', () => {
    const base = {
      object: 'projects.docs-set' as const,
      product: null,
      set: { key: 'api-reference' as const, label: 'API reference', reference: true },
    }
    const entry = {
      pageId: 'pg_1',
      pageKey: 'api/issues',
      title: 'Issues',
      summary: null,
      anchor: null,
      operation: null,
      method: null,
      depth: 0,
    }
    const archivedAt = '2026-11-18T18:20:00.000Z'

    const parsed = docsSetMenuSchema.parse({
      ...base,
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            entry,
            { ...entry, pageId: 'pg_2', archivedAt: null },
            { ...entry, pageId: 'pg_3', archivedAt },
          ],
        },
      ],
    })
    expect(parsed.groups[0]?.items.map((item) => item.archivedAt)).toEqual([
      undefined,
      null,
      archivedAt,
    ])
    expect(
      docsSetMenuSchema.safeParse({
        ...base,
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [{ ...entry, archivedAt: 'not-a-timestamp' }],
          },
        ],
      }).success
    ).toBe(false)
    expect(
      docsSetMenuSchema.safeParse({
        ...base,
        groups: [
          {
            key: 'general',
            title: 'General',
            items: [{ ...entry, archivedAt: 1792199000 }],
          },
        ],
      }).success
    ).toBe(false)
  })
})
