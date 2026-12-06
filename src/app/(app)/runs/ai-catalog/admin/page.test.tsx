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

  it('renders administration controls when projects.platform.manage is held', async () => {
    mockRequireAppAccess.mockResolvedValue({
      subject: { userId: 'usr_1' },
      modules: ['delivery'],
      permissions: [
        'delivery.view',
        'delivery.manage',
        'projects.platform.manage',
      ],
      features: [],
      experiments: {},
    })
    mockFamilies.mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            key: 'claude',
            name: 'Claude',
            developerOrgKey: 'anthropic',
            parentKey: null,
            modelCount: 2,
            childCount: 1,
          },
          {
            key: 'claude-opus',
            name: 'Claude Opus',
            developerOrgKey: 'anthropic',
            parentKey: 'claude',
            modelCount: 2,
            childCount: 0,
          },
        ],
        has_more: false,
      },
      error: null,
    })
    mockDevelopers.mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            key: 'anthropic',
            name: 'Anthropic',
            logoKey: 'anthropic',
            modelCount: 4,
            familyCount: 2,
          },
        ],
        has_more: false,
      },
      error: null,
    })
    mockSyncStatus.mockResolvedValue({
      data: {
        object: 'projects.ai-catalog-sync-status',
        sources: [],
        runs: [],
      },
      error: null,
    })
    mockSyncRuns.mockResolvedValue({
      data: { object: 'list', data: [], has_more: false },
      error: null,
    })

    const element = await AiCatalogAdminPage()
    render(element)

    expect(
      screen.queryByTestId('catalog-admin-forbidden')
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sync now' })
    ).toBeInTheDocument()
    expect(screen.getByText('Model families')).toBeInTheDocument()
    expect(screen.getByText('Manual model overrides')).toBeInTheDocument()
  })
})
