import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsEntityRelations, DocsHomeData } from './docs-data.js'

const mocks = vi.hoisted(() => ({
  pages: vi.fn(),
  pageByKey: vi.fn(),
  catalog: vi.fn(),
  detail: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: mocks, software: { detail: mocks.detail } },
}))
afterEach(cleanup)
function catalogOf(over: Record<string, unknown> = {}) {
  return {
    object: 'projects.docs-catalog',
    project: { id: 'project', key: 'PRJ', name: 'Project', description: null },
    products: [],
    projectSets: [],
    projectOverviewPageKey: null,
    ...over,
  }
}
beforeEach(() => {
  mocks.pages.mockResolvedValue({ data: [], error: null })
  mocks.catalog.mockResolvedValue({ data: catalogOf(), error: null })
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
  it('says Docs are unavailable when the catalog cannot be read', async () => {
    mocks.catalog.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try later' },
    })
    render(
      await DocsHomeData({
        orgId: 'org',
        projectId: 'project',
        base: '/projects/project/docs',
        canMaintain: false,
      })
    )
    expect(screen.getByText('Docs are unavailable')).toBeTruthy()
  })
})
