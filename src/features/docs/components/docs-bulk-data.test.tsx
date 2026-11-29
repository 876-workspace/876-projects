/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsNavPage } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  listPages: vi.fn(),
}))

vi.mock('../docs-bulk-server.js', () => ({
  listMaintainerDocsPages: mocks.listPages,
}))

const { DocsBulkData } = await import('./docs-bulk-data.js')

const samplePage: DocsNavPage = {
  id: 'pg_1',
  key: 'guides/intro',
  title: 'Introduction',
  summary: null,
  mode: 'overview',
  lifecycle: 'active',
  entityId: null,
  parentPageId: null,
  navigationOrder: 0,
  archivedAt: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listPages.mockResolvedValue({ data: [samplePage], error: null })
})

afterEach(cleanup)

describe('DocsBulkData', () => {
  it('returns null without fetching for readers without docs.maintain', async () => {
    const { container } = render(
      await DocsBulkData({
        orgId: 'org_1',
        projectId: 'prj_1',
        userId: 'usr_1',
        base: '/projects/prj_1/docs',
        canMaintain: false,
      })
    )
    expect(container.firstChild).toBeNull()
    expect(mocks.listPages).not.toHaveBeenCalled()
  })

  it('loads pages with initialShowArchived and renders maintainer controls', async () => {
    render(
      await DocsBulkData({
        orgId: 'org_1',
        projectId: 'prj_1',
        userId: 'usr_1',
        base: '/projects/prj_1/docs',
        canMaintain: true,
        initialShowArchived: true,
      })
    )
    expect(mocks.listPages).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      includeArchived: true,
    })
    expect(screen.getByLabelText('Select Introduction')).toBeInTheDocument()
    expect(
      (screen.getByLabelText('Show archived') as HTMLInputElement).checked
    ).toBe(true)
  })

  it('renders a notice when the page list fails to load', async () => {
    mocks.listPages.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/unavailable',
        message: 'Could not reach Projects API.',
      },
    })
    render(
      await DocsBulkData({
        orgId: 'org_1',
        projectId: 'prj_1',
        userId: 'usr_1',
        base: '/projects/prj_1/docs',
        canMaintain: true,
      })
    )
    expect(
      screen.getByText('Docs pages could not be loaded')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Could not reach Projects API.')
    ).toBeInTheDocument()
  })
})
