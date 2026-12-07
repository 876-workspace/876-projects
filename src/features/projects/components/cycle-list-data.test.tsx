/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listProjects: vi.fn(),
  listCycles: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
    cycles: { list: mocks.listCycles },
  },
}))

import { CycleListData } from './cycle-list-data.js'

afterEach(cleanup)

const CYCLE = {
  id: 'cyc_1',
  projectId: 'prj_1',
  name: 'Sprint 14',
  status: 'completed' as const,
  startsAt: '2026-11-01',
  endsAt: '2026-11-14',
  progress: { completed: 8, total: 10 },
}

describe('CycleListData', () => {
  beforeEach(() => {
    mocks.context.mockResolvedValue({ orgId: 'org_1' })
    mocks.listProjects.mockResolvedValue({
      data: { data: [{ id: 'prj_1', name: 'Console' }] },
      error: null,
    })
    mocks.listCycles.mockResolvedValue({
      data: { data: [CYCLE] },
      error: null,
    })
  })

  it('uses the defined DataTable phone-row classes', async () => {
    const markup = renderToStaticMarkup(await CycleListData({}))

    expect(markup).toContain('ds-mrow')
    expect(markup).toContain('class="ds-mrow-lead"')
    expect(markup).toContain('ds-mrow-meta')
    expect(markup).toContain('class="ds-mrow-trailing"')
    expect(markup).toContain('ds-mrow-chevron')
    expect(markup).toContain('Sprint 14')
    expect(markup).toContain('8/10')
    expect(markup).toContain('Completed')
    for (const undefinedClass of [
      'ds-mrow-main',
      'ds-mrow-title',
      'ds-mrow-sub',
      'ds-mrow-tail',
      'ds-mrow-chev ',
      'ds-mrow-chev"',
    ]) {
      expect(markup).not.toContain(undefinedClass)
    }
  })

  it('renders desktop columns and phone roles with links', async () => {
    const { container } = render(await CycleListData({}))

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Sprint 14' })
    ).toHaveAttribute('href', '/cycles/cyc_1')
    expect(within(table).getByText('8/10')).toBeInTheDocument()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Sprint 14' }
      )
    ).toHaveAttribute('href', '/cycles/cyc_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'Completed'
    )
    const metaValues = [
      ...phoneRow.querySelectorAll('.ds-mrow-meta > span:not([hidden])'),
    ].map((node) => node.textContent)
    expect(metaValues.length).toBeGreaterThan(0)
  })

  it('renders the empty state in both desktop and phone views', async () => {
    mocks.listCycles.mockResolvedValue({ data: { data: [] }, error: null })
    const { container } = render(await CycleListData({}))

    expect(
      within(screen.getByRole('table')).getByText('No cycles found.')
    ).toBeInTheDocument()
    expect(
      within(
        container.querySelector('[data-slot="data-table-rows"]') as HTMLElement
      ).getByText('No cycles found.')
    ).toBeInTheDocument()
  })
})
