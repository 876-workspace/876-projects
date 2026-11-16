/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  apiSet,
  catalogFixture,
  guidesSet,
  menuFixture,
} from '../docs-catalog-fixtures.js'
import { docsBreadcrumb, productTabs } from '../docs-catalog.js'
import { DocsBreadcrumb } from './docs-breadcrumb.js'
import { DocsProductTabs } from './docs-product-tabs.js'
import { DocsProjectBlock } from './docs-project-block.js'
import { DocsSetMenuNav } from './docs-set-menu.js'
import { DocsSetView } from './docs-set-view.js'

afterEach(cleanup)

const base = '/projects/prj_1/docs'

describe('DocsProjectBlock', () => {
  it('shows products with their sets and a Reference row titled set · product', () => {
    render(<DocsProjectBlock catalog={catalogFixture()} base={base} />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'PROJ' })
    ).toBeInTheDocument()
    const product = screen.getByRole('link', { name: 'Projects API' })
    expect(product).toHaveAttribute('href', `${base}/products/projects-api`)
    const reference = screen
      .getByRole('heading', { name: 'Reference' })
      .closest('div')!
    expect(
      within(reference).getByRole('link', {
        name: /API reference · Projects API/,
      })
    ).toHaveAttribute('href', `${base}/products/projects-api/api-reference`)
  })

  it("links a product's overview to the product page and its other sets to the set page", () => {
    render(<DocsProjectBlock catalog={catalogFixture()} base={base} />)
    const card = screen
      .getByRole('link', { name: 'Projects API' })
      .closest('li')!
    expect(
      within(card).getByRole('link', { name: 'Overview' })
    ).toHaveAttribute('href', `${base}/products/projects-api`)
    expect(within(card).getByRole('link', { name: 'Guides' })).toHaveAttribute(
      'href',
      `${base}/products/projects-api/guides`
    )
  })

  it('renders a Start here row with Guides for a Project with only hand-written pages', () => {
    render(
      <DocsProjectBlock
        catalog={catalogFixture({ products: [], projectSets: [guidesSet] })}
        base={base}
      />
    )
    const start = screen
      .getByRole('heading', { name: 'Start here' })
      .closest('div')!
    expect(within(start).getByRole('link', { name: /Guides/ })).toHaveAttribute(
      'href',
      `${base}/sets/guides`
    )
    expect(screen.queryByRole('heading', { name: 'Reference' })).toBeNull()
  })

  it('links Start here Overview to the Project overview page when there is one', () => {
    render(
      <DocsProjectBlock
        catalog={catalogFixture({
          products: [],
          projectSets: [guidesSet],
          projectOverviewPageKey: 'docs-home',
        })}
        base={base}
      />
    )
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      `${base}/docs-home`
    )
  })

  it('renders nothing for a Project with no visible pages', () => {
    const { container } = render(
      <DocsProjectBlock
        catalog={catalogFixture({
          products: [
            {
              ...catalogFixture().products[0]!,
              sets: [],
              overviewPageKey: null,
            },
          ],
          projectSets: [],
        })}
        base={base}
      />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('lists a Project reference set under Reference with the Project name', () => {
    render(
      <DocsProjectBlock
        catalog={catalogFixture({
          products: [],
          projectSets: [guidesSet, apiSet],
        })}
        base={base}
      />
    )
    expect(
      screen.getByRole('link', { name: /API reference · PROJ/ })
    ).toHaveAttribute('href', `${base}/sets/api-reference`)
  })
})

describe('DocsProductTabs', () => {
  it('marks only the active tab current', () => {
    const tabs = productTabs(base, catalogFixture().products[0]!)
    render(<DocsProductTabs tabs={tabs} activeKey="guides" />)
    const nav = screen.getByRole('navigation', { name: 'Doc sets' })
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Overview', 'Guides', 'API reference'])
    expect(within(nav).getByRole('link', { name: 'Guides' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(
      within(nav).getByRole('link', { name: 'Overview' })
    ).not.toHaveAttribute('aria-current')
  })

  it('scrolls sideways on narrow screens', () => {
    const tabs = productTabs(base, catalogFixture().products[0]!)
    render(<DocsProductTabs tabs={tabs} activeKey="overview" />)
    expect(screen.getByRole('list').className).toContain('overflow-x-auto')
  })
})

describe('DocsSetMenuNav', () => {
  it('shows groups then items by label, an anchor link and the selected page, with no method badge (D06)', () => {
    render(
      <DocsSetMenuNav
        menu={menuFixture()}
        base={base}
        activePageId="pg_issues"
      />
    )
    const nav = screen.getByRole('navigation', { name: 'API reference pages' })
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['The Issue object', 'Create an Issue', 'The Goal object'])
    expect(
      within(nav).getByRole('link', { name: /Create an Issue/ })
    ).toHaveAttribute('href', `${base}/projects-api/issues#issues-create`)
    expect(within(nav).queryByText('POST')).not.toBeInTheDocument()
    expect(within(nav).getByText('Issues')).toBeInTheDocument()
    expect(
      within(nav).getByRole('link', { name: 'The Issue object' })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(nav).getByRole('link', { name: 'The Goal object' })
    ).not.toHaveAttribute('aria-current')
  })

  it('renders the computed label, clamps it to two lines with the full text as a tooltip, and never scrolls sideways', () => {
    const fixture = menuFixture()
    const long =
      'Retrieve the guidance version that applies to this organization right now'
    fixture.groups[0]!.items[1] = {
      ...fixture.groups[0]!.items[1]!,
      title: 'POST /v1/issues',
      label: long,
    }
    render(<DocsSetMenuNav menu={fixture} base={base} />)
    const nav = screen.getByRole('navigation', { name: 'API reference pages' })
    expect(nav.className).toContain('overflow-x-hidden')
    const link = within(nav).getByRole('link', { name: long })
    expect(link).toHaveAttribute('title', long)
    expect(within(link).getByText(long).className).toContain('line-clamp-2')
    expect(within(nav).queryByText('POST /v1/issues')).not.toBeInTheDocument()
  })

  it('shows group titles in Title Case at normal weight, never uppercase, under their category', () => {
    const fixture = menuFixture()
    fixture.groups = fixture.groups.map((group) => ({
      ...group,
      category: 'Core resources',
    }))
    render(<DocsSetMenuNav menu={fixture} base={base} />)
    const nav = screen.getByRole('navigation', { name: 'API reference pages' })
    const heading = within(nav).getByText('Issues')
    expect(heading.className).not.toContain('uppercase')
    expect(heading.className).toContain('font-normal')
    expect(within(nav).getAllByText('Core resources')).toHaveLength(1)
  })

  it('scrolls the active item into view on load', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(
      <DocsSetMenuNav
        menu={menuFixture()}
        base={base}
        activePageId="pg_goals"
      />
    )
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('marks the anchored item when the anchor is selected', () => {
    render(
      <DocsSetMenuNav
        menu={menuFixture()}
        base={base}
        activePageId="pg_issues"
        activeAnchor="issues-create"
      />
    )
    expect(
      screen.getByRole('link', { name: /Create an Issue/ })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      screen.getByRole('link', { name: 'The Issue object' })
    ).not.toHaveAttribute('aria-current')
  })
})

describe('DocsBreadcrumb', () => {
  it('renders each part as a link and the last as current when asked', () => {
    const crumbs = docsBreadcrumb({
      base,
      projectName: 'PROJ',
      product: { key: 'projects-api', name: 'Projects API' },
      set: { key: 'api-reference', label: 'API reference' },
    })
    render(<DocsBreadcrumb crumbs={crumbs} currentLast />)
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(nav).getAllByRole('listitem')).toHaveLength(4)
    expect(within(nav).getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      '/docs'
    )
    expect(within(nav).getByText('API reference')).toHaveAttribute(
      'aria-current',
      'page'
    )
  })
})

describe('DocsSetView', () => {
  it('lists groups and items in menu order, with the set tab current and anchors kept', () => {
    render(
      <DocsSetView
        catalog={catalogFixture()}
        menu={menuFixture()}
        base={base}
      />
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Projects API' })
    ).toBeInTheDocument()
    expect(
      within(
        screen.getByRole('navigation', { name: 'Breadcrumb' })
      ).getAllByRole('listitem')
    ).toHaveLength(4)
    expect(
      within(screen.getByRole('navigation', { name: 'Doc sets' })).getByRole(
        'link',
        { name: 'API reference' }
      )
    ).toHaveAttribute('aria-current', 'page')
    const headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent)
    expect(headings).toEqual(['Issues', 'Goals'])
    // Landing list (the menu in the left column also links these items).
    const landing = screen
      .getByRole('heading', { name: 'Issues', level: 3 })
      .closest('section')!
    expect(
      within(landing)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      `${base}/projects-api/issues`,
      `${base}/projects-api/issues#issues-create`,
    ])
    expect(within(landing).getByText('An Issue.')).toBeInTheDocument()
  })

  it("indents a Project set's child pages under their parent", () => {
    const menu = menuFixture({
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            {
              pageId: 'pg_parent',
              pageKey: 'self-hosting',
              title: 'Self-hosting',
              summary: null,
              anchor: null,
              operation: null,
              method: null,
              depth: 0,
            },
            {
              pageId: 'pg_child',
              pageKey: 'self-hosting/backups',
              title: 'Backups',
              summary: null,
              anchor: null,
              operation: null,
              method: null,
              depth: 1,
            },
          ],
        },
      ],
    })
    const { container } = render(
      <DocsSetView
        catalog={catalogFixture({ products: [], projectSets: [guidesSet] })}
        menu={menu}
        base={base}
      />
    )
    // The Project's own tab bar and a three-part breadcrumb.
    expect(
      within(screen.getByRole('navigation', { name: 'Doc sets' })).getAllByRole(
        'link'
      )
    ).toHaveLength(1)
    expect(
      within(
        screen.getByRole('navigation', { name: 'Breadcrumb' })
      ).getAllByRole('listitem')
    ).toHaveLength(3)
    const depths = [...container.querySelectorAll('li[data-depth]')].map(
      (item) => [item.textContent, item.getAttribute('data-depth')]
    )
    expect(depths).toEqual(
      expect.arrayContaining([
        ['Self-hosting', '0'],
        ['Backups', '1'],
      ])
    )
    const backups = screen
      .getAllByRole('link', { name: 'Backups' })
      .map((link) => link.closest('li')!)
    for (const item of backups)
      expect(item.getAttribute('data-depth')).toBe('1')
    expect(
      backups.some((item) =>
        item.getAttribute('style')?.includes('padding-left')
      )
    ).toBe(true)
  })
})
