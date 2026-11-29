/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type {
  DocsPage,
  DocsPageDetail,
  DocsSection,
} from '@876/projects/contracts'
import { DocsMobileSections } from './docs-mobile.js'

function makeSection(
  overrides: Partial<DocsSection> & { id: string }
): DocsSection {
  return {
    object: 'projects.docs-section',
    tenantId: 'ten',
    projectId: 'prj',
    pageId: 'page-1',
    key: overrides.id,
    title: overrides.id,
    order: 0,
    owner: 'authored',
    bodyMarkdown: `body of ${overrides.id}`,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function makeDetail(sections: DocsSection[]): DocsPageDetail {
  const page: DocsPage = {
    object: 'projects.docs-page',
    structureVersion: 1,
    id: 'page-1',
    tenantId: 'ten',
    projectId: 'prj',
    key: 'guide',
    title: 'Guide',
    summary: null,
    entityId: null,
    mode: 'how-to',
    audience: 'developer',
    visibility: 'internal',
    lifecycle: 'active',
    parentPageId: null,
    navigationOrder: null,
    publishedRevisionId: 'rev-1',
    createdAt: 1,
    updatedAt: 1,
  }
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    page,
    sections,
    parents: [],
  }
}

describe('DocsMobileSections', () => {
  it('lists one anchor link per published section', () => {
    render(
      <DocsMobileSections
        detail={makeDetail([
          makeSection({ id: 'setup', key: 'setup', title: 'Setup' }),
          makeSection({ id: 'deploy', key: 'deploy', title: 'Deploy' }),
        ])}
        unit={null}
      />
    )
    const nav = screen.getByRole('navigation', { name: 'On this page' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#setup',
      '#deploy',
    ])
    expect(within(nav).getByText('Setup')).toBeInTheDocument()
    expect(within(nav).getByText('Deploy')).toBeInTheDocument()
  })

  it('renders nothing when the page has no sections', () => {
    const { container } = render(
      <DocsMobileSections detail={makeDetail([])} unit={null} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('stays hidden on desktop where DocsToc renders', () => {
    const { container } = render(
      <DocsMobileSections
        detail={makeDetail([makeSection({ id: 'setup' })])}
        unit={null}
      />
    )
    expect(container.firstElementChild?.className).toContain('xl:hidden')
  })

  it('starts collapsed and expands to the section links on toggle', async () => {
    const user = userEvent.setup()
    render(
      <DocsMobileSections
        detail={makeDetail([makeSection({ id: 'setup' })])}
        unit={null}
      />
    )
    const disclosure = document.querySelector('details')
    expect(disclosure).not.toHaveAttribute('open')
    await user.click(screen.getByText('On this page'))
    expect(disclosure).toHaveAttribute('open')
    expect(
      screen.getByRole('link', { name: 'setup' }).getAttribute('href')
    ).toBe('#setup')
    await user.click(screen.getByText('On this page'))
    expect(disclosure).not.toHaveAttribute('open')
  })

  it('exposes section titles and keys only, never section bodies', () => {
    render(
      <DocsMobileSections
        detail={makeDetail([
          makeSection({
            id: 'secret-body',
            key: 'secret-body',
            title: 'Secret Body',
            bodyMarkdown: 'unpublished draft sentence 7f3a9c',
          }),
        ])}
        unit={null}
      />
    )
    expect(screen.getByText('Secret Body')).toBeInTheDocument()
    expect(
      screen.queryByText(/unpublished draft sentence/)
    ).not.toBeInTheDocument()
  })
})
