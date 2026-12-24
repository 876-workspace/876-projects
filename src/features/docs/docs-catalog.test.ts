import { describe, expect, it } from 'vitest'

import {
  decodeSegment,
  docsMenuItemHref,
  docsSetHref,
  flattenSetMenu,
  menuPageIds,
  placementLabelsByPageKey,
  placementTabs,
  productTabs,
  projectTabs,
  selectedMenuItem,
  setMenuPrevNext,
} from './docs-catalog.js'
import {
  catalogFixture,
  guidesSet,
  menuFixture,
  placementFixture,
} from './docs-catalog-fixtures.js'

const base = '/projects/prj_1/docs'

describe('doc set routes', () => {
  it('links a doc set to the publication of its kind, for a product or the Project', () => {
    expect(docsSetHref(base, 'projects-api', 'api-reference')).toBe(
      `${base}/api-reference`
    )
    expect(docsSetHref(base, null, 'guides')).toBe(`${base}/guides`)
    expect(decodeSegment('a%2Fb')).toBe('a/b')
    expect(decodeSegment('%E0%A4%A')).toBe('%E0%A4%A')
  })

  it('links a menu item to pageKey#anchor only when it has an anchor', () => {
    const [object, create] = flattenSetMenu(menuFixture())
    expect(docsMenuItemHref(base, object!)).toBe(`${base}/projects-api/issues`)
    expect(docsMenuItemHref(base, create!)).toBe(
      `${base}/projects-api/issues#issues-create`
    )
  })
})

describe('tabs', () => {
  it('puts Overview first, then the sets present, in catalog order', () => {
    const product = catalogFixture().products[0]!
    expect(productTabs(base, product).map((tab) => tab.label)).toEqual([
      'Overview',
      'Guides',
      'API reference',
    ])
    expect(productTabs(base, product)[0]!.href).toBe(base)
  })

  it('lists the Project sets for a placement with no product', () => {
    const catalog = catalogFixture()
    expect(
      placementTabs(
        base,
        catalog,
        placementFixture({
          product: null,
          set: { key: 'guides', label: 'Guides', reference: false },
        })
      ).map((tab) => tab.href)
    ).toEqual([`${base}/guides`])
    expect(projectTabs(base, [guidesSet])).toHaveLength(1)
  })
})

describe('set menus', () => {
  it('marks the anchored item when an anchor is given, else the first of the page', () => {
    const menu = menuFixture()
    expect(selectedMenuItem(menu, 'pg_issues')?.title).toBe('The Issue object')
    expect(selectedMenuItem(menu, 'pg_issues', 'issues-create')?.title).toBe(
      'Create an Issue'
    )
    expect(selectedMenuItem(menu, 'missing')).toBeUndefined()
  })

  it('follows the menu order for previous and next, one entry per page', () => {
    const menu = menuFixture()
    expect(setMenuPrevNext(menu, 'pg_issues')).toEqual({
      prev: null,
      next: expect.objectContaining({ pageId: 'pg_goals' }),
    })
    expect(setMenuPrevNext(menu, 'pg_goals').prev?.pageId).toBe('pg_issues')
    expect(setMenuPrevNext(menu, 'missing')).toEqual({ prev: null, next: null })
  })

  it('takes the union of menus as the visible pages and names each placement', () => {
    const catalog = catalogFixture()
    const guides = menuFixture({
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            {
              pageId: 'pg_intro',
              pageKey: 'intro',
              title: 'Intro',
              summary: null,
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
          ],
        },
      ],
    })
    const menus = [menuFixture(), guides]
    expect([...menuPageIds(menus)].sort()).toEqual([
      'pg_goals',
      'pg_intro',
      'pg_issues',
    ])
    const labels = placementLabelsByPageKey(catalog, menus)
    expect(labels.get('projects-api/issues')).toEqual({
      product: 'Projects API',
      set: 'API reference',
    })
    expect(labels.get('intro')).toEqual({ product: 'PROJ', set: 'Guides' })
  })
})
