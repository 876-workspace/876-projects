import { describe, expect, it } from 'vitest'
import type {
  DocsPublication,
  DocsPublicationDetail,
} from '@876/projects/contracts'

import {
  NO_PUBLICATION,
  findPublication,
  publicationCards,
  publicationMenu,
  publicationPageHref,
  publicationTabs,
} from './docs-publications.js'

const base = '/projects/prj_1/docs'

function publication(
  overrides: Partial<DocsPublication> = {}
): DocsPublication {
  return {
    object: 'projects.docs-publication',
    id: 'dpbk_api',
    projectId: 'prj_1',
    kind: 'api-reference',
    title: '876 Projects API reference',
    slug: '876-projects-api-reference',
    description: null,
    subjectEntityId: null,
    visibility: 'internal',
    profile: 'stripe',
    position: 4,
    pageCount: 12,
    createdAt: 1,
    updatedAt: 1766150000,
    ...overrides,
  }
}

const sdk = publication({
  id: 'dpbk_sdk',
  kind: 'sdk-reference',
  title: '876 Projects SDK reference',
  slug: '876-projects-sdk-reference',
  position: 5,
  pageCount: 30,
})
const guides = publication({
  id: 'dpbk_guides',
  kind: 'guides',
  title: 'Guides',
  slug: 'guides',
  position: 2,
  pageCount: 0,
})

describe('publication cards', () => {
  it('lists written publications in position order, then required ones not written yet', () => {
    const cards = publicationCards(
      base,
      [sdk, publication(), guides],
      [
        {
          kind: 'error-reference',
          title: '876 Projects Error reference',
          reason: 'The project has 40 error codes.',
        },
        {
          kind: 'api-reference',
          title: '876 Projects API reference',
          reason: 'The project has 12 API endpoints.',
        },
      ]
    )
    expect(cards.map((card) => [card.state, card.title])).toEqual([
      ['written', '876 Projects API reference'],
      ['written', '876 Projects SDK reference'],
      ['missing', '876 Projects Error reference'],
    ])
    expect(cards[0]).toMatchObject({
      kindLabel: 'API reference',
      href: `${base}/876-projects-api-reference`,
      pageCount: 12,
      visibility: 'internal',
    })
    expect(cards[2]).toMatchObject({
      kindLabel: 'Error reference',
      reason: 'The project has 40 error codes.',
    })
  })
})

describe('finding a publication from the route', () => {
  it('matches the slug, then the kind of the project’s own publication', () => {
    const list = [
      publication(),
      sdk,
      publication({
        id: 'x',
        slug: 'billing-api',
        subjectEntityId: 'swent_billing',
      }),
    ]
    expect(findPublication(list, '876-projects-sdk-reference')?.id).toBe(
      'dpbk_sdk'
    )
    expect(findPublication(list, 'api-reference')?.id).toBe('dpbk_api')
    expect(findPublication(list, 'billing-api')?.id).toBe('x')
    expect(findPublication(list, 'issues/list')).toBeUndefined()
    expect(publicationPageHref(base, NO_PUBLICATION, 'a/b c')).toBe(
      `${base}/pages/a/b%20c`
    )
  })
})

describe('publication switcher', () => {
  it('offers written publications by slug, placed in layers by their kind', () => {
    expect(publicationTabs(base, [sdk, guides, publication()])).toEqual([
      {
        key: '876-projects-api-reference',
        label: '876 Projects API reference',
        layerKey: 'api-reference',
        href: `${base}/876-projects-api-reference`,
      },
      {
        key: '876-projects-sdk-reference',
        label: '876 Projects SDK reference',
        layerKey: 'sdk-reference',
        href: `${base}/876-projects-sdk-reference`,
      },
    ])
  })
})

describe('publication sidebar', () => {
  it('turns the page tree into groups: loose pages first, then each parent with its children', () => {
    const detail: DocsPublicationDetail = {
      ...sdk,
      pages: [
        {
          id: 'p1',
          key: 'sdk/overview',
          title: 'Overview',
          unitKind: 'overview',
          unitKey: null,
          navigationOrder: 1,
          children: [],
        },
        {
          id: 'p2',
          key: 'sdk/issues',
          title: 'Issues',
          unitKind: 'sdk-resource',
          unitKey: 'sdk-resource:sdk/issues',
          navigationOrder: 2,
          children: [
            {
              id: 'p3',
              key: 'sdk/issues/list',
              title: 'List issues',
              unitKind: 'sdk-method',
              unitKey: null,
              navigationOrder: 1,
              children: [],
            },
          ],
        },
      ],
    }
    const menu = publicationMenu(detail)
    expect(menu.set).toEqual({
      key: 'sdk-reference',
      label: '876 Projects SDK reference',
      reference: true,
    })
    expect(
      menu.groups.map((group) => [
        group.title,
        group.items.map((item) => [item.pageKey, item.depth]),
      ])
    ).toEqual([
      ['Pages', [['sdk/overview', 0]]],
      [
        'Issues',
        [
          ['sdk/issues', 0],
          ['sdk/issues/list', 1],
        ],
      ],
    ])
  })
})
