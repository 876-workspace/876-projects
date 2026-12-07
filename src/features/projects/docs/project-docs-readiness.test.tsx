/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectDocsReadinessData } from '@876/projects/project-reads'

const mocks = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: unknown; href: string }) => (
    <a href={href}>{children as never}</a>
  ),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ prefetch: vi.fn(), push: mocks.push, refresh: vi.fn() }),
}))

import { ProjectDocsReadiness } from './project-docs-readiness'

afterEach(cleanup)

function data(
  approvalEnabled: boolean,
  readiness: 'current' | 'awaiting-approval' = 'current',
  pageKey: string | null = 'billing/api'
): ProjectDocsReadinessData {
  const row = {
    id: 'unit_1',
    kind: 'docs-unit' as const,
    title: 'Billing API',
    pageKey,
    unitKind: 'endpoint',
    rawStatus: 'draft',
    readiness,
    readinessLabel:
      readiness === 'current' ? 'Up to date' : 'Awaiting approval',
    provenance: {
      entity: { id: 'ent_1', key: 'billing', name: 'Billing entity' },
      plan: { id: 'plan_1', title: 'Billing plan' },
      issue: null,
      run: null,
      report: null,
    },
    updatedAt: 1_700_000_000,
  }
  return {
    object: 'projects.project-docs-readiness',
    projectId: 'prj_1',
    approvalEnabled,
    counts: {
      current: 1,
      'needs-update': 0,
      missing: 0,
      'awaiting-approval': 0,
      pendingTotal: 0,
    },
    truncated: false,
    rows: [row],
    byReadiness: {
      current: [row],
      'needs-update': [],
      missing: [],
      'awaiting-approval': [],
    },
  } as unknown as ProjectDocsReadinessData
}

describe('ProjectDocsReadiness coverage tabs', () => {
  it('shows the rewriting note beside a flagged readiness state', () => {
    const fixture = data(false)
    fixture.rows[0].needsRewriting = true
    render(<ProjectDocsReadiness projectId="prj_1" data={fixture} />)
    const table = screen.getByRole('table')
    const cell = within(table).getByText('Needs rewriting').closest('td')!
    expect(within(cell).getByText('Up to date')).toBeInTheDocument()
  })

  it('hides Awaiting approval while approval is off', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(false)} />)
    const names = screen
      .getAllByRole('button')
      .map((button) => button.textContent?.replace(/\d+$/, ''))
    expect(names).toEqual(['All', 'Up to date', 'Out of date', 'Not written'])
  })

  it('shows Awaiting approval when approval is on', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(true)} />)
    expect(
      screen.getByRole('button', { name: /Awaiting approval/ })
    ).toBeInTheDocument()
  })

  it('renders the readiness label supplied by the SDK', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(false)} />)
    expect(screen.getAllByText('Up to date').length).toBeGreaterThan(0)
  })

  it('links awaiting-approval rows to the Maintain page view', () => {
    const { container } = render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={data(true, 'awaiting-approval', 'billing/new page')}
      />
    )
    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Billing API' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/maintain/pages/billing/new%20page'
    )
    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Billing API' }
      )
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/maintain/pages/billing/new%20page'
    )
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'Awaiting approval'
    )
  })

  it('links other rows to the reader page', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(true)} />)
    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Billing API' })
    ).toHaveAttribute('href', '/projects/prj_1/docs/billing/api')
  })

  it('shows plain columns, the product and doc set, and no internal keys', () => {
    const { container } = render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={data(false)}
        placements={{
          'billing/api': { product: 'Projects API', set: 'API reference' },
        }}
      />
    )
    const table = screen.getByRole('table')
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent)
    ).toEqual(['Page', 'Product', 'Doc set', 'State', 'Changed by', 'Updated'])
    expect(within(table).getByText('Projects API')).toBeInTheDocument()
    expect(within(table).getByText('API reference')).toBeInTheDocument()
    expect(screen.queryByText('Kind')).toBeNull()
    expect(container.textContent).not.toMatch(/unit-|billing\/api|draft/)
    expect(container.querySelector('caption')).toBeNull()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    const meta = [
      ...phoneRow.querySelectorAll('.ds-mrow-meta > span:not([hidden])'),
    ].map((node) => node.textContent)
    expect(meta).toEqual(['Projects API', 'API reference'])
  })

  it("shows the Project's name as the product of a Project page", () => {
    render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={data(false)}
        placements={{ 'billing/api': { product: 'PROJ', set: 'Guides' } }}
      />
    )
    const table = screen.getByRole('table')
    const row = within(table)
      .getByRole('link', { name: 'Billing API' })
      .closest('tr')!
    expect(row).toHaveTextContent('PROJ')
    expect(row).toHaveTextContent('Guides')
  })

  it('shows dashes when a page has no placement', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(false)} />)
    const table = screen.getByRole('table')
    const row = within(table)
      .getByRole('link', { name: 'Billing API' })
      .closest('tr')!
    expect(within(row).getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })

  it('never lists the page entity under Changed by', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(false)} />)
    expect(screen.queryByText('Billing entity')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Billing plan' })
    ).toBeInTheDocument()
  })

  it('shows a dash when nothing changed the page', () => {
    const empty = data(false)
    empty.rows[0]!.provenance = {
      entity: null,
      plan: null,
      issue: null,
      run: null,
      report: null,
    }
    render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={empty}
        placements={{
          'billing/api': { product: 'Projects API', set: 'API reference' },
        }}
      />
    )
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('says so when a tab is empty', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ProjectDocsReadiness projectId="prj_1" data={data(false)} />
    )
    await user.click(screen.getByRole('button', { name: /Not written/ }))
    expect(
      within(screen.getByRole('table')).getByText('Nothing is in this state.')
    ).toBeInTheDocument()
    expect(
      within(
        container.querySelector('[data-slot="data-table-rows"]') as HTMLElement
      ).getByText('Nothing is in this state.')
    ).toBeInTheDocument()
  })

  it('keeps phone row click navigation for rows without a page key', async () => {
    mocks.push.mockReset()
    const user = userEvent.setup()
    const { container } = render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={data(false, 'current', null)}
      />
    )

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    ) as HTMLElement
    expect(within(phoneRow).queryByRole('link')).toBeNull()

    await user.click(phoneRow)
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/docs')
  })
})
