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
  it('shows products with their sets and a Reference row titled by set with the product under it, no counts and no Project description (D03)', () => {
    render(<DocsProjectBlock catalog={catalogFixture()} base={base} />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'PROJ' })
    ).toBeInTheDocument()
    const product = screen.getByRole('link', { name: 'Projects API' })
    expect(product).toHaveAttribute('href', `${base}/products/projects-api`)
    const reference = screen
      .getByRole('heading', { name: 'Reference' })
      .closest('div')!
    const card = within(reference).getByRole('link', { name: /API reference/ })
    expect(card).toHaveAttribute(
      'href',
      `${base}/products/projects-api/api-reference`
    )
    expect(card.textContent).toBe('API referenceProjects API')
    expect(screen.queryByText('The Projects product.')).toBeNull()
    expect(screen.queryByText(/\d+ pages?$/)).toBeNull()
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

  it('renders the Project name and "No pages yet" without inventing categories for a Project with no visible pages', () => {
    render(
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
    expect(
      screen.getByRole('heading', { level: 2, name: 'PROJ' })
    ).toBeInTheDocument()
    expect(screen.getByText('No pages yet')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Start here' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Reference' })).toBeNull()
    expect(screen.queryByText('The Projects product.')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Maintain' })).toBeNull()
  })

  it('lists a Project reference set under Reference by its set name alone', () => {
    render(
      <DocsProjectBlock
        catalog={catalogFixture({
          products: [],
          projectSets: [guidesSet, apiSet],
        })}
        base={base}
      />
    )
    expect(screen.getByRole('link', { name: 'API reference' })).toHaveAttribute(
      'href',
      `${base}/sets/api-reference`
    )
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
    // jsdom lays nothing out; a visible menu has client rects.
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
      {},
    ] as unknown as DOMRectList)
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
  it('reads in reader mode: one header with the switcher, no Project title, description or tabs, three panes (D03)', () => {
    const { container } = render(
      <DocsSetView
        catalog={catalogFixture()}
        menu={menuFixture()}
        base={base}
        canMaintain={false}
      />
    )
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Projects API' })
    ).toBeNull()
    expect(
      screen.getByRole('heading', { level: 1, name: 'API reference' })
    ).toBeInTheDocument()
    expect(screen.queryByText('The Projects product.')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Doc sets' })).toBeNull()
    expect(
      container.querySelectorAll('[data-docs-reader-header]')
    ).toHaveLength(1)
    expect(
      within(screen.getByRole('list', { name: 'Doc sets' })).getByRole('link', {
        name: 'API reference',
      })
    ).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: 'Maintain' })).toBeNull()
    expect(
      container
        .querySelector('[data-docs-shell]')
        ?.getAttribute('data-docs-shell')
    ).toBe('reference')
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
        canMaintain
      />
    )
    // The Project's own set: a plain label in the header, two panes.
    expect(screen.queryByRole('list', { name: 'Doc sets' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Maintain' })).toHaveAttribute(
      'href',
      `${base}/maintain`
    )
    expect(
      container
        .querySelector('[data-docs-shell]')
        ?.getAttribute('data-docs-shell')
    ).toBe('guide')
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
