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
vi.mock('../../../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../../../../_components/project-tabs.js', () => ({
  ProjectTabs: () => null,
}))

const { default: Page, generateMetadata } = await import('./page')

import {
  catalogFixture,
  menuFixture,
} from '@/features/docs/docs-catalog-fixtures'

const page = (productKey: string, setKey: string) =>
  Page({ params: Promise.resolve({ projectId: 'prj_1', productKey, setKey }) })

beforeEach(() => {
  mocks.catalog.mockResolvedValue({ data: catalogFixture(), error: null })
  mocks.setMenu.mockResolvedValue({ data: menuFixture(), error: null })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Doc set page', () => {
  it('renders the groups and items in the order the menu gives, anchors kept', async () => {
    render(await page('projects-api', 'api-reference'))
    expect(mocks.setMenu).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'api-reference',
      { product: 'projects-api' }
    )
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(['Issues', 'Goals'])
    const hrefs = screen
      .getAllByRole('link', { name: /Issue|Goal/ })
      .map((link) => link.getAttribute('href'))
    expect(hrefs).toContain(
      '/projects/prj_1/docs/projects-api/issues#issues-create'
    )
    expect(
      within(screen.getByRole('list', { name: 'Doc sets' })).getByRole('link', {
        name: 'API reference',
      })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Projects API' })
    ).toBeNull()
  })

  it('is not found for an unknown product, an unknown set or a set the product lacks', async () => {
    await expect(page('nope', 'api-reference')).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
    await expect(page('projects-api', 'nope')).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(page('projects-api', 'cli-reference')).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
  })

  it('titles the page {set} · {product}', async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({
          projectId: 'prj_1',
          productKey: 'projects-api',
          setKey: 'api-reference',
        }),
      })
    ).toEqual({ title: 'API reference · Projects API' })
  })
})
