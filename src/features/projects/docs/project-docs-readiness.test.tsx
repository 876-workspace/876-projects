/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectDocsReadinessData } from '@876/projects/project-reads'

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: unknown; href: string }) => (
    <a href={href}>{children as never}</a>
  ),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ prefetch: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}))

import { ProjectDocsReadiness } from './project-docs-readiness'

afterEach(cleanup)

function data(
  approvalEnabled: boolean,
  readiness: 'current' | 'awaiting-approval' = 'current',
  pageKey = 'billing/api'
): ProjectDocsReadinessData {
  const row = {
    id: 'unit_1',
    kind: 'docs-unit' as const,
    title: 'Billing API',
    pageKey,
    unitKind: 'page',
    rawStatus: 'draft',
    readiness,
    readinessLabel:
      readiness === 'current' ? 'Up to date' : 'Awaiting approval',
    provenance: {
      entity: null,
      plan: null,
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
    render(
      <ProjectDocsReadiness
        projectId="prj_1"
        data={data(true, 'awaiting-approval', 'billing/new page')}
      />
    )
    expect(screen.getByRole('link', { name: 'Billing API' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/maintain/pages/billing/new%20page'
    )
  })

  it('links other rows to the reader page', () => {
    render(<ProjectDocsReadiness projectId="prj_1" data={data(true)} />)
    expect(screen.getByRole('link', { name: 'Billing API' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/billing/api'
    )
  })
})
