import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsHomeData } from './docs-data.js'

const mocks = vi.hoisted(() => ({ pages: vi.fn(), projectConfig: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({ projects: { docs: mocks } }))
afterEach(cleanup)
beforeEach(() => {
  mocks.pages.mockResolvedValue({ data: [], error: null })
  mocks.projectConfig.mockResolvedValue({
    data: { categoryGroups: ['Start here', 'Product', 'Guides'] },
    error: null,
  })
})

describe('repository-free Docs reader', () => {
  it('opens with no sources and offers manual page creation without provider setup', async () => {
    render(
      await DocsHomeData({
        orgId: 'org',
        projectId: 'project',
        base: '/projects/project/docs',
        canMaintain: true,
      })
    )
    expect(screen.getByText('No documentation yet')).toBeTruthy()
    expect(
      screen.getByText('Docs build up as work is done on this project.')
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Create page' }).getAttribute('href')
    ).toBe('/projects/project/docs/new')
    expect(screen.queryByText(/GitHub|repository|connect/i)).toBeNull()
  })
  it('keeps creation behind the maintainer capability', async () => {
    render(
      await DocsHomeData({
        orgId: 'org',
        projectId: 'project',
        base: '/projects/project/docs',
        canMaintain: false,
      })
    )
    expect(screen.getByText('No documentation yet')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Create page' })).toBeNull()
  })
  it('renders only categories with real content', async () => {
    mocks.pages.mockResolvedValue({
      error: null,
      data: [
        {
          id: 'product',
          key: 'product',
          title: 'Product',
          summary: 'Product behavior.',
          mode: 'overview',
          lifecycle: 'active',
          entityId: null,
          parentPageId: null,
          navigationOrder: 0,
        },
      ],
    })
    render(
      await DocsHomeData({
        orgId: 'org',
        projectId: 'project',
        base: '/projects/project/docs',
        canMaintain: true,
      })
    )
    expect(screen.getByRole('link', { name: 'Product' })).toBeTruthy()
    expect(screen.queryByText('Guides')).toBeNull()
    expect(screen.queryByText('Start here')).toBeNull()
  })
})
