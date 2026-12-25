import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const {
  mockRequireAppAccess,
  mockRequireProjectsContext,
  mockFamilies,
  mockDevelopers,
  mockSyncStatus,
  mockSyncRuns,
} = vi.hoisted(() => ({
  mockRequireAppAccess: vi.fn(),
  mockRequireProjectsContext: vi.fn(),
  mockFamilies: vi.fn(),
  mockDevelopers: vi.fn(),
  mockSyncStatus: vi.fn(),
  mockSyncRuns: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mockRequireAppAccess,
  requireProjectsContext: mockRequireProjectsContext,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      catalog: {
        families: mockFamilies,
        developers: mockDevelopers,
        syncStatus: mockSyncStatus,
      },
    },
    aiCatalogAdmin: {
      syncRuns: mockSyncRuns,
    },
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

import AiCatalogAdminPage from './page'

describe('AiCatalogAdminPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRequireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
    })
  })

  it('hides administration controls and shows forbidden notice without projects.platform.manage', async () => {
    mockRequireAppAccess.mockResolvedValue({
      subject: { userId: 'usr_1' },
      modules: ['delivery'],
      permissions: ['delivery.view', 'delivery.manage'],
      features: [],
      experiments: {},
    })

    const element = await AiCatalogAdminPage()
    render(element)

    expect(screen.getByTestId('catalog-admin-forbidden')).toBeInTheDocument()
    expect(
      screen.getByText(/needs the platform manage permission/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sync now' })
    ).not.toBeInTheDocument()
    expect(mockSyncRuns).not.toHaveBeenCalled()
  })
})
