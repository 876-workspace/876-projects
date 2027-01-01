import { act, render, screen } from '@testing-library/react'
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

import AgentsSettingsPage from './page.js'

describe('/settings/agents page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['settings.view', 'settings.edit'],
    })
    mocks.requireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
    })
    mocks.definitions.mockResolvedValue({
      data: [
        {
          key: 'planning.repoStorage',
          label: 'Plans in the repository',
          description: 'Whether agents may write plans into the repository.',
          scopes: ['organization'],
          group: 'planning',
          enforced: true,
          agentVisible: true,
          agentLabel: 'plans in repo',
          requiresFeature: null,
          default: 'ask',
          jsonSchema: {
            type: 'string',
            enum: ['ask', 'during-work', 'permanent', 'never'],
          },
        },
      ],
      error: null,
    })
    mocks.list.mockResolvedValue({
      data: { preferences: [], unknownKeys: [] },
      error: null,
    })
  })

  it('renders page header and preference form for organization', async () => {
    const page = await AgentsSettingsPage({})
    render(page)

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'settings.view',
    })
    expect(
      screen.getByRole('heading', { name: 'Agents & planning', level: 1 })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'How agents plan, write, delegate and use AI in this organization. Your own instructions and repository instructions always come first.'
      )
    ).toBeInTheDocument()
  })

  it('displays notice when error searchParam is present', async () => {
    const page = await AgentsSettingsPage({
      searchParams: Promise.resolve({ error: 'Failed to update setting' }),
    })
    render(page)

    expect(
      screen.getByText('Preference could not be saved')
    ).toBeInTheDocument()
    expect(screen.getByText('Failed to update setting')).toBeInTheDocument()
  })

  it('says that the settings could not be read instead of showing defaults', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/preferences-unavailable',
        message: 'The settings could not be read.',
      },
    })
    const page = await AgentsSettingsPage({})
    await act(async () => void render(page))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The settings could not be read.'
    )
  })
})
