import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireProjectsContext: vi.fn(),
  definitions: vi.fn(),
  list: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: mocks.requireProjectsContext,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    preferences: {
      definitions: mocks.definitions,
      list: mocks.list,
    },
  },
}))

import PersonalAgentsSettingsPage from './page.js'

describe('/settings/personal-agents page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['projects.view'],
    })
    mocks.requireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_me',
    })
    mocks.definitions.mockResolvedValue({
      data: [
        {
          key: 'writing.detailLevel',
          label: 'Detail level',
          description: 'Adaptive, detailed, or exhaustive plans.',
          scopes: ['organization', 'user'],
          group: 'writing',
          enforced: false,
          agentVisible: true,
          agentLabel: 'detail level',
          requiresFeature: null,
          default: 'adaptive',
          jsonSchema: {
            type: 'string',
            enum: ['adaptive', 'detailed', 'exhaustive'],
          },
        },
      ],
      error: null,
    })
    mocks.list.mockResolvedValue({
      data: [],
      error: null,
    })
  })

  it('renders page header and preference form for user', async () => {
    const page = await PersonalAgentsSettingsPage({})
    render(page)

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(
      screen.getByRole('heading', { name: 'Your agent settings', level: 1 })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Personal choices within what your organization allows.')
    ).toBeInTheDocument()
  })

  it('displays notice when error searchParam is present', async () => {
    const page = await PersonalAgentsSettingsPage({
      searchParams: Promise.resolve({ error: 'Personal setting failed' }),
    })
    render(page)

    expect(
      screen.getByText('Preference could not be saved')
    ).toBeInTheDocument()
    expect(screen.getByText('Personal setting failed')).toBeInTheDocument()
  })
})
