import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  getOverview: vi.fn(),
  listShadowResults: vi.fn(),
  listUserLinks: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      getOverview: mocks.getOverview,
      listShadowResults: mocks.listShadowResults,
      listUserLinks: mocks.listUserLinks,
    },
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

const { default: Page } = await import('./page.js')
const { GitHubIntegrationData } =
  await import('./_components/github-integration-data.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({})
  mocks.context.mockResolvedValue({ orgId: 'org_1', userId: 'user_1' })
  mocks.getOverview.mockResolvedValue({
    data: {
      object: 'github-overview',
      connection: {
        state: 'active',
        accountLogin: 'acme-org',
        installationId: '123',
        suspendedAt: null,
        removedAt: null,
        missingPermissions: [],
        missingEvents: [],
        advice: null,
      },
      repositories: [],
      health: {
        lastWebhookAt: null,
        lastReconcileAt: null,
        pendingWebhooks: 0,
        recentFailures: [],
        missingPermissions: [],
        missingEvents: [],
      },
      projectOptions: [],
    },
    error: null,
  })
  mocks.listShadowResults.mockResolvedValue({ data: [], error: null })
  mocks.listUserLinks.mockResolvedValue({
    data: { data: [], has_more: false },
    error: null,
  })
})

describe('Settings GitHub Integration Page', () => {
  it('guards page with integrations module and projects.view permission', async () => {
    const page = await Page()
    render(page)

    expect(mocks.access).toHaveBeenCalledWith({
      module: 'integrations',
      permission: 'projects.view',
    })
    expect(
      screen.getByRole('heading', { name: 'GitHub integration', level: 1 })
    ).toBeInTheDocument()
  })

  it('loads overview data and renders GitHubIntegrationsManager', async () => {
    const content = await GitHubIntegrationData({
      orgId: 'org_1',
      canEdit: true,
    })
    render(content)

    expect(mocks.getOverview).toHaveBeenCalledWith('org_1')
    expect(
      screen.getByRole('region', { name: 'Connection' })
    ).toBeInTheDocument()
    expect(screen.getByText(/acme-org/)).toBeInTheDocument()
  })
})
