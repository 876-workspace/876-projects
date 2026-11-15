/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ systemMap: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { software: { systemMap: mocks.systemMap } },
}))
vi.mock('./docs-exhibit.js', () => ({ DocsExhibit: () => null }))

import { SystemMapData } from './system-map-data.js'

afterEach(cleanup)

describe('SystemMapData', () => {
  it('shows a notice when the System map cannot be read', async () => {
    mocks.systemMap.mockResolvedValue({
      data: null,
      error: { message: 'No access' },
    })
    render(await SystemMapData({ orgId: 'org_1' }))
    expect(screen.getByRole('alert')).toHaveTextContent('No access')
    expect(mocks.systemMap).toHaveBeenCalledWith('org_1')
  })

  it('renders nothing when no Application is mapped', async () => {
    mocks.systemMap.mockResolvedValue({
      data: {
        object: 'projects.system-map',
        applications: [],
        relations: [],
        endToEndWorkflows: [],
        truncated: false,
      },
      error: null,
    })
    const { container } = render(await SystemMapData({ orgId: 'org_1' }))
    expect(container).toBeEmptyDOMElement()
  })
})
