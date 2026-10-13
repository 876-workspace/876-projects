// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { listOf, makeMilestone, makeProject } from '../test-fixtures'

const mocks = vi.hoisted(() => ({
  listAll: vi.fn(),
  listProjects: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  usePathname: () => '/projects/milestones',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    milestones: {
      listAll: mocks.listAll,
    },
    projects: {
      list: mocks.listProjects,
    },
  },
}))

import { MilestonesData } from './milestones-data'

afterEach(cleanup)

describe('MilestonesData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAll.mockResolvedValue({
      data: listOf([makeMilestone()]),
      error: null,
    })
    mocks.listProjects.mockResolvedValue({
      data: listOf([makeProject()]),
      error: null,
    })
  })

  it('renders milestone rows with their project names', async () => {
    render(await MilestonesData({ organizationId: 'org_1', base: '/projects' }))

    expect(mocks.listAll).toHaveBeenCalledWith('org_1', undefined)
    expect(screen.getByText('Integration')).toBeInTheDocument()
    expect(screen.getByText('Falcon Heavy')).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()
  })

  it('passes the status filter through to the API', async () => {
    render(
      await MilestonesData({
        organizationId: 'org_1',
        base: '/projects',
        status: 'completed',
      })
    )

    expect(mocks.listAll).toHaveBeenCalledWith('org_1', {
      status: 'completed',
    })
  })

  it('keeps the table shell and shows a banner when loading fails', async () => {
    mocks.listAll.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'boom' },
    })

    render(await MilestonesData({ organizationId: 'org_1', base: '/projects' }))

    expect(
      screen.getByText('Some milestone data could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('No milestones yet.')).toBeInTheDocument()
  })
})
