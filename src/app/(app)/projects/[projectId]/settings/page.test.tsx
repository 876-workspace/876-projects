import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireProjectsContext: vi.fn(),
  projectSettingsData: vi.fn(),
  projectRulesData: vi.fn(),
  definitions: vi.fn(),
  list: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: mocks.requireProjectsContext,
}))

vi.mock('@/features/projects/overview/settings-data', () => ({
  ProjectSettingsData: mocks.projectSettingsData,
}))

vi.mock('@/features/guidance/components/project-rules-data', () => ({
  ProjectRulesData: mocks.projectRulesData,
}))

vi.mock('../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => <nav>Breadcrumb</nav>,
}))

vi.mock('../_components/project-tabs.js', () => ({
  ProjectTabs: () => <div>Tabs</div>,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    preferences: {
      definitions: mocks.definitions,
      list: mocks.list,
    },
  },
}))

import ProjectSettingsPage from './page.js'

describe('ProjectSettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['projects.view', 'settings.edit'],
    })
    mocks.requireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
    })
    mocks.projectSettingsData.mockReturnValue(
      <div>ProjectSettingsDataContent</div>
    )
    mocks.projectRulesData.mockReturnValue(<div>ProjectRulesDataContent</div>)
    mocks.definitions.mockResolvedValue({
      data: [
        {
          key: 'planning.repoStorage',
          label: 'Plans in the repository',
          description: 'Whether agents may write plans into the repository.',
          scopes: ['project'],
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
      data: [],
      error: null,
    })
  })

  it('renders Agents & planning section with project scope', async () => {
    const page = await ProjectSettingsPage({
      params: Promise.resolve({ projectId: 'prj_1' }),
    })
    render(page)

    expect(
      screen.getByRole('heading', { name: 'Agents & planning', level: 2 })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Rules and skills', level: 2 })
    ).toBeInTheDocument()
  })

  it('renders error notice when error searchParam is present', async () => {
    const page = await ProjectSettingsPage({
      params: Promise.resolve({ projectId: 'prj_1' }),
      searchParams: Promise.resolve({
        error: 'Failed to update project setting',
      }),
    })
    render(page)

    expect(
      screen.getByText('Preference could not be saved')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Failed to update project setting')
    ).toBeInTheDocument()
  })
})
