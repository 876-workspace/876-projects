/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { catalogFixture } from '../docs-catalog-fixtures.js'
import { DocsHubData } from './docs-hub-data.js'

const mocks = vi.hoisted(() => ({ list: vi.fn(), catalog: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.list },
    docs: { catalog: mocks.catalog },
  },
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
})

function empty(id: string, name: string) {
  return catalogFixture({
    project: { id, key: id, name, description: null },
    products: [],
    projectSets: [],
  })
}

describe('DocsHubData', () => {
  it('renders one block for the Project that has products, and lists reference sets', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }, { id: 'prj_2' }] },
      error: null,
    })
    mocks.catalog.mockImplementation(async (_org: string, id: string) => ({
      data: id === 'prj_1' ? catalogFixture() : empty('prj_2', 'Empty one'),
      error: null,
    }))
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'PROJ' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs'
    )
    expect(screen.queryByText('Empty one')).toBeNull()
    expect(
      screen.getByRole('link', { name: /^API reference\s*Projects API$/ })
    ).toBeInTheDocument()
    expect(mocks.list).toHaveBeenCalledWith('org_1', { limit: 25 })
    // Search is per Project: no box with two Projects.
    expect(screen.queryByRole('search')).toBeNull()
  })

  it('shows the search box, pointed at the Project, when the reader has exactly one Project', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }] },
      error: null,
    })
    mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getByRole('search')).toHaveAttribute(
      'action',
      '/projects/prj_1/docs'
    )
  })

  it('shows the empty state when no Project has products', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_2' }] },
      error: null,
    })
    mocks.catalog.mockResolvedValue({
      data: empty('prj_2', 'Empty'),
      error: null,
    })
    render(await DocsHubData({ orgId: 'org_1' }))
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument()
  })

  it('skips a Project whose catalog cannot be read', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [{ id: 'prj_1' }, { id: 'prj_3' }] },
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
