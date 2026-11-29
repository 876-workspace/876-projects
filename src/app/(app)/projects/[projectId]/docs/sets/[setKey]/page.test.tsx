/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ catalog: vi.fn(), setMenu: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { catalog: mocks.catalog, setMenu: mocks.setMenu } },
}))
vi.mock('../../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../../../_components/project-tabs.js', () => ({
  ProjectTabs: () => null,
}))

const { default: Page, generateMetadata } = await import('./page')

import {
  catalogFixture,
  guidesSet,
  menuFixture,
} from '@/features/docs/docs-catalog-fixtures'

const item = (pageId: string, title: string, depth: number) => ({
  pageId,
  pageKey: pageId,
  title,
  summary: null,
  anchor: null,
  operation: null,
  method: null,
  depth,
})

beforeEach(() => {
  mocks.catalog.mockResolvedValue({
    data: catalogFixture({ products: [], projectSets: [guidesSet] }),
    error: null,
  })
  mocks.setMenu.mockResolvedValue({
    data: menuFixture({
      product: null,
      set: { key: 'guides', label: 'Guides', reference: false },
      groups: [
        {
          key: 'general',
          title: 'General',
          items: [
            item('self-hosting', 'Self-hosting', 0),
            item('self-hosting/backups', 'Backups', 1),
          ],
        },
      ],
    }),
    error: null,
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("Project's own doc set page", () => {
  it('shows the reader header with the one Project set as a plain label and indents children under their parent (D03)', async () => {
    render(
      await Page({
        params: Promise.resolve({ projectId: 'prj_1', setKey: 'guides' }),
      })
    )
    expect(mocks.setMenu).toHaveBeenCalledWith('org_1', 'prj_1', 'guides', {})
    const location = screen.getByRole('navigation', { name: 'Docs location' })
    expect(
      within(location).queryByRole('list', { name: 'Doc sets' })
    ).toBeNull()
    expect(
      within(location)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Docs', 'PROJ'])
    expect(within(location).getByText('Guides')).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
    const depthOf = (title: string) =>
      screen
        .getAllByRole('link', { name: title })
        .map((link) => link.closest('li')!.getAttribute('data-depth'))
    // The menu renders in two mount points (narrow and wide), plus the landing list.
    expect(depthOf('Self-hosting')).toEqual(['0', '0', '0'])
    expect(depthOf('Backups')).toEqual(['1', '1', '1'])
  })

  it('is not found for a set the Project does not have', async () => {
    await expect(
      Page({
        params: Promise.resolve({ projectId: 'prj_1', setKey: 'metrics' }),
      })
    ).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('titles the page {set} · {Project}', async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({ projectId: 'prj_1', setKey: 'guides' }),
      })
    ).toEqual({ title: 'Guides · PROJ' })
  })
})
