import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsEntityRelations, DocsHomeData } from './docs-data.js'

const mocks = vi.hoisted(() => ({
  pages: vi.fn(),
  projectConfig: vi.fn(),
  detail: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: mocks, software: { detail: mocks.detail } },
}))
afterEach(cleanup)
beforeEach(() => {
  mocks.pages.mockResolvedValue({ data: [], error: null })
  mocks.projectConfig.mockResolvedValue({
    data: { categoryGroups: ['Start here', 'Product', 'Guides'] },
    error: null,
  })
})

describe('Docs entity relations', () => {
  it.each([true, false])(
    'shows the other Project key and name, with correct maintenance links (canMaintain=%s)',
    async (canMaintain) => {
      mocks.detail.mockResolvedValue({
        data: {
          entity: {
            id: 'swent_invoice',
            key: 'invoice',
            name: 'Invoice',
            parentEntityId: null,
          },
          relations: [
            {
              id: 'rel_billing',
              type: 'depends-on',
              relatedEntity: {
                id: 'swent_billing',
                key: 'shared/billing',
                name: 'Billing API',
              },
              otherProject: { id: 'prj_billing', key: 'BILL', name: 'Billing' },
            },
          ],
        },
        error: null,
      })
      // A page in this Project cannot supply the URL for a foreign entity.
      mocks.pages.mockResolvedValue({
        data: [{ entityId: 'swent_billing', key: 'local-billing' }],
        error: null,
      })
      render(
        await DocsEntityRelations({
          orgId: 'org',
          projectId: 'prj_invoice',
          entityId: 'swent_invoice',
          canMaintain,
        })
      )
      expect(screen.getByText('BILL').getAttribute('title')).toBe('Billing')
      if (canMaintain) {
        expect(
          screen.getByRole('link', { name: 'Billing API' }).getAttribute('href')
        ).toBe('/projects/prj_billing/docs/maintain/entities/shared%2Fbilling')
      } else {
        expect(screen.getByText('Billing API')).toBeTruthy()
        expect(screen.queryByRole('link', { name: 'Billing API' })).toBeNull()
      }
    }
  )

  it('keeps same-Project reader links and omits a Project label', async () => {
    mocks.detail.mockResolvedValue({
      data: {
        entity: {
          id: 'swent_invoice',
          key: 'invoice',
          name: 'Invoice',
          parentEntityId: null,
        },
        relations: [
          {
            id: 'rel_local',
            type: 'depends-on',
            relatedEntity: {
              id: 'swent_local',
              key: 'local',
              name: 'Local API',
            },
            otherProject: null,
          },
        ],
      },
      error: null,
    })
    mocks.pages.mockResolvedValue({
      data: [{ entityId: 'swent_local', key: 'local-api' }],
      error: null,
    })
    render(
      await DocsEntityRelations({
        orgId: 'org',
        projectId: 'prj_invoice',
        entityId: 'swent_invoice',
        canMaintain: false,
      })
    )
    expect(
      screen.getByRole('link', { name: 'Local API' }).getAttribute('href')
    ).toBe('/projects/prj_invoice/docs/local-api')
    expect(screen.queryByText('BILL')).toBeNull()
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
