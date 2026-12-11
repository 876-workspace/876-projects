/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { catalogFixture } from '../docs-catalog-fixtures.js'
import { DocsHubData } from './docs-hub-data.js'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  docsReadiness: vi.fn(),
  catalog: vi.fn(),
  gaps: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      list: mocks.list,
      docsReadiness: mocks.docsReadiness,
    },
    docs: {
      catalog: mocks.catalog,
      gaps: mocks.gaps,
    },
  },
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.gaps.mockResolvedValue({
    data: {
      depth: 'standard',
      totals: { missing: 0, stub: 0, stale: 0, incomplete: 0, ok: 0 },
      unbound: [],
      gaps: [],
      templates: {},
      hasMore: false,
      nextCursor: null,
    },
    error: null,
  })
  mocks.docsReadiness.mockResolvedValue({
    data: {
      approvalEnabled: false,
      counts: {
        current: 0,
        'awaiting-approval': 0,
        'needs-review': 0,
        incomplete: 0,
        stub: 0,
        stale: 0,
      },
      rows: [],
    },
    error: null,
  })
})

function empty(id: string, name: string) {
  return catalogFixture({
    project: { id, key: id, name, description: null },
    products: [],
    projectSets: [],
  })
}

describe('DocsHubData', () => {
  it('lists every readable Project, shows "No pages yet" for empty ones, and hides maintainer text from readers', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }, { id: 'prj_2' }], has_more: false },
      error: null,
    })
    mocks.catalog.mockImplementation(async (_org: string, id: string) => ({
      data: id === 'prj_1' ? catalogFixture() : empty('prj_2', 'Empty one'),
      error: null,
    }))
    render(await DocsHubData({ orgId: 'org_1', canMaintain: false }))
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'PROJ' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs'
    )
    expect(screen.getByRole('link', { name: 'Empty one' })).toHaveAttribute(
      'href',
      '/projects/prj_2/docs'
    )
    const emptySection = screen
      .getByRole('heading', { level: 2, name: 'Empty one' })
      .closest('section')!
    expect(within(emptySection).getByText('No pages yet')).toBeInTheDocument()
    expect(within(emptySection).queryByText(/Missing:/i)).toBeNull()
    expect(within(emptySection).queryByRole('link', { name: 'Maintain' })).toBeNull()
    expect(within(emptySection).queryByRole('link', { name: 'Create page' })).toBeNull()
    expect(within(emptySection).queryByRole('heading', { name: 'Start here' })).toBeNull()
    expect(within(emptySection).queryByRole('heading', { name: 'Reference' })).toBeNull()
    expect(mocks.gaps).not.toHaveBeenCalled()
    expect(mocks.docsReadiness).not.toHaveBeenCalled()
    expect(
      screen.getByRole('link', { name: /^API reference\s*Projects API$/ })
    ).toBeInTheDocument()
    expect(mocks.list).toHaveBeenCalledWith('org_1', { limit: 25 })
    // Search is per Project: no box with two Projects.
    expect(screen.queryByRole('search')).toBeNull()
  })

  it('shows concrete missing details and maintainer links for empty projects when canMaintain is true', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_2' }, { id: 'prj_3' }], has_more: false },
      error: null,
    })
    mocks.catalog.mockImplementation(async (_org: string, id: string) => ({
      data:
        id === 'prj_2'
          ? empty('prj_2', 'Billing')
          : empty('prj_3', 'Fresh App'),
      error: null,
    }))
    mocks.gaps.mockImplementation(async (_org: string, id: string) => ({
      data:
        id === 'prj_2'
          ? {
              depth: 'standard',
              totals: { missing: 3, stub: 1, stale: 0, incomplete: 0, ok: 0 },
              unbound: [{ entityId: 'e1', entityKey: 'billing' }],
              gaps: [],
              templates: {},
              hasMore: false,
              nextCursor: null,
            }
          : {
              depth: 'standard',
              totals: { missing: 0, stub: 0, stale: 0, incomplete: 0, ok: 0 },
              unbound: [],
              gaps: [],
              templates: {},
              hasMore: false,
              nextCursor: null,
            },
      error: null,
    }))
    render(await DocsHubData({ orgId: 'org_1', canMaintain: true }))
    const billing = screen
      .getByRole('heading', { level: 2, name: 'Billing' })
      .closest('section')!
    expect(within(billing).getByText('No pages yet')).toBeInTheDocument()
    expect(
      within(billing).getByText('Missing: 3 missing pages, 1 stub, 1 unbound entity.')
    ).toBeInTheDocument()
    expect(within(billing).getByRole('link', { name: 'Maintain' })).toHaveAttribute(
      'href',
      '/projects/prj_2/docs/maintain'
    )
    expect(
      within(billing).getByRole('link', { name: 'Create page' })
    ).toHaveAttribute('href', '/projects/prj_2/docs/new')

    const fresh = screen
      .getByRole('heading', { level: 2, name: 'Fresh App' })
      .closest('section')!
    expect(
      within(fresh).getByText(
        'No software entities mapped yet. Run docs.init or create a page.'
      )
    ).toBeInTheDocument()
  })

  it('shows the search box, pointed at the Project, when the reader has exactly one Project', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }], has_more: false },
      error: null,
    })
    mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getByRole('search')).toHaveAttribute(
      'action',
      '/projects/prj_1/docs'
    )
  })

  it('keeps the first project visible when the second page fails', async () => {
    mocks.list
      .mockResolvedValueOnce({ data: { data: [{ id: 'prj_1' }], has_more: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: 'projects/unavailable', message: 'Try later' } })
    mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(mocks.list).toHaveBeenLastCalledWith('org_1', {
      limit: 25,
      startingAfter: 'prj_1',
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Not all projects could be loaded')
    expect(screen.getByRole('link', { name: 'PROJ' })).toBeInTheDocument()
    expect(screen.queryByRole('search')).toBeNull()
  })

  it('shows the empty state when there are no readable Projects', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [], has_more: false },
      error: null,
    })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument()
  })

  it('shows an empty Project block rather than hiding it when its catalog has zero pages', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_2' }], has_more: false },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: empty('prj_2', 'Empty'),
      error: null,
    })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(
      screen.getByRole('heading', { level: 2, name: 'Empty' })
    ).toBeInTheDocument()
    expect(screen.getByText('No pages yet')).toBeInTheDocument()
    expect(screen.queryByText('Nothing here yet.')).toBeNull()
  })

  it('skips a Project whose catalog cannot be read', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }, { id: 'prj_3' }], has_more: false },
      error: null,
    })
    mocks.catalog.mockImplementation(async (_org: string, id: string) =>
      id === 'prj_1'
        ? { data: catalogFixture(), error: null }
        : { data: null, error: { code: 'projects/forbidden', message: 'no' } }
    )
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
  })

  it('says Docs are unavailable when the Projects cannot be listed', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try later' },
    })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getByText('Docs are unavailable')).toBeInTheDocument()
  })
})
