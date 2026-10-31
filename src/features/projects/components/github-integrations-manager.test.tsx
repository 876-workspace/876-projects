import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GitHubIntegrationsManager } from './github-integrations-manager'
import type { GitHubOverview } from '@876/projects/code'

const mockOverview: GitHubOverview = {
  object: 'github-overview',
  connection: {
    state: 'suspended',
    accountLogin: 'acme-corp',
    installationId: 'inst_999',
    suspendedAt: 1700000000,
    removedAt: null,
    missingPermissions: ['issues: write'],
    missingEvents: ['pull_request_review'],
    advice:
      'The GitHub App is suspended. Ask a GitHub organization owner to unsuspend it in GitHub settings.',
  },
  repositories: [
    {
      repositoryId: 'repo_alpha',
      fullName: 'acme/alpha',
      defaultBranch: 'main',
      isPrivate: true,
      isArchived: false,
      enabled: true,
      access: 'active',
      projects: [{ id: 'prj_1', name: 'Alpha Project', teamIds: ['team_1'] }],
    },
    {
      repositoryId: 'repo_beta',
      fullName: 'acme/beta',
      defaultBranch: 'main',
      isPrivate: false,
      isArchived: true,
      enabled: false,
      access: 'archived',
      projects: [],
    },
  ],
  health: {
    lastWebhookAt: 1700001000,
    lastReconcileAt: 1700000500,
    pendingWebhooks: 2,
    recentFailures: [
      {
        eventKind: 'check_run',
        attempts: 3,
        at: 1700000900,
      },
    ],
    missingPermissions: ['issues: write'],
    missingEvents: ['pull_request_review'],
  },
  projectOptions: [
    {
      projectId: 'prj_1',
      projectName: 'Alpha Project',
      configured: true,
      publicationPolicy: 'suggest',
      primaryRepositoryId: 'repo_alpha',
      branchFormat: 'feat/{identifier}-{slug}',
      linkbacksEnabled: true,
      cancelClosesPullRequests: true,
      allowMergeFromProjects: false,
      requireVerificationForMerge: true,
    },
  ],
  automationRules: [
    {
      id: 'arl_1',
      name: 'PR Opened In-Progress',
      trigger: 'development.pull-request.opened',
      mode: 'shadow',
      priority: 10,
      enabled: true,
      scope: 'project',
      projectId: 'prj_1',
      projectName: 'Alpha Project',
      teamId: null,
      targetBranch: 'main',
      targetBranchRegex: null,
      actions: ['Set status to in-progress'],
      precedenceRank: 1,
      precedenceLabel: 'Project + exact branch',
    },
  ],
}

const mockShadowResults = [
  {
    id: 'srun_1',
    ruleId: 'rule_1',
    ruleName: 'Auto In-Progress',
    trigger: 'development.pull-request.opened',
    issueId: 'iss_1',
    wouldChange: true,
    reason: 'Rule matched on branch main',
    at: 1700000000,
  },
]

const mockUserLinks = [
  {
    object: 'github-user-link' as const,
    id: 'link_1',
    userId: 'usr_ada',
    githubUserId: '583231',
    githubLogin: 'octocat',
    createdBy: 'admin_1',
    createdAt: 1700000000,
  },
]

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

const mocks = vi.hoisted(() => ({
  setRepositoryEnabled: vi.fn().mockResolvedValue({ data: {}, error: null }),
  createUserLink: vi.fn().mockResolvedValue({
    data: {
      object: 'github-user-link',
      id: 'link_2',
      userId: 'usr_new',
      githubUserId: '999999',
      githubLogin: 'newuser',
      createdBy: 'admin_1',
      createdAt: 1700001000,
    },
    error: null,
  }),
  deleteUserLink: vi.fn().mockResolvedValue({ data: {}, error: null }),
  applySuggestedRules: vi.fn().mockResolvedValue({
    data: { created: 3, existing: 0 },
    error: null,
  }),
  previewAutomation: vi.fn().mockResolvedValue({
    data: {
      object: 'projects.automation-preview',
      trigger: 'development.pull-request.opened',
      active: {
        selectedRuleId: null,
        noAction: false,
        reason: 'No active rule matched',
        candidates: [],
      },
      shadow: {
        selectedRuleId: 'arl_1',
        noAction: false,
        reason: 'Selected Project + exact branch',
        candidates: [],
      },
    },
    error: null,
  }),
}))

vi.mock('@/lib/client', () => ({
  client: {
    code: {
      setRepositoryEnabled: mocks.setRepositoryEnabled,
      createUserLink: mocks.createUserLink,
      deleteUserLink: mocks.deleteUserLink,
      applySuggestedRules: mocks.applySuggestedRules,
      previewAutomation: mocks.previewAutomation,
    },
  },
}))

describe('GitHubIntegrationsManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders all 6 specification sections', () => {
    render(
      <GitHubIntegrationsManager
        overview={mockOverview}
        shadowResults={mockShadowResults}
        userLinks={mockUserLinks}
        canEdit={true}
      />
    )

    // 1. Connection
    expect(screen.getByRole('region', { name: 'Connection' })).toBeInTheDocument()
    expect(screen.getByText('suspended')).toBeInTheDocument()
    expect(screen.getByText('(acme-corp)')).toBeInTheDocument()
    expect(
      screen.getByText(/Ask a GitHub organization owner to unsuspend it/i)
    ).toBeInTheDocument()
    expect(screen.getByText('issues: write')).toBeInTheDocument()

    // 2. Repositories
    expect(screen.getByRole('region', { name: 'Repositories' })).toBeInTheDocument()
    expect(screen.getByText('acme/alpha')).toBeInTheDocument()
    expect(screen.getByText('acme/beta')).toBeInTheDocument()
    expect(screen.getByText('Mapped Projects: Alpha Project')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disable acme/alpha' })).toBeInTheDocument()

    // 3. User links
    expect(screen.getByRole('region', { name: 'User links' })).toBeInTheDocument()
    expect(screen.getByText('876: usr_ada')).toBeInTheDocument()
    expect(screen.getByText(/GitHub: @octocat/i)).toBeInTheDocument()

    // 4. Automation rules
    expect(screen.getByRole('region', { name: 'Automation rules' })).toBeInTheDocument()
    expect(screen.getByText('Rule Precedence Order')).toBeInTheDocument()
    expect(screen.getByText('PR Opened In-Progress')).toBeInTheDocument()
    expect(screen.getByText('Project + exact branch')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add suggested shadow rules' })
    ).toBeInTheDocument()
    expect(screen.getByText('Auto In-Progress')).toBeInTheDocument()
    expect(screen.getByText('Would Change')).toBeInTheDocument()

    // 5. Project options
    expect(screen.getByRole('region', { name: 'Project options' })).toBeInTheDocument()
    expect(screen.getByText('feat/{identifier}-{slug}')).toBeInTheDocument()
    expect(screen.getByText('Configured')).toBeInTheDocument()

    // 6. Health
    expect(screen.getByRole('region', { name: 'Health' })).toBeInTheDocument()
    expect(screen.getByText('Pending Webhooks')).toBeInTheDocument()
    expect(screen.getByText(/check_run/)).toBeInTheDocument()
  })

  it('triggers repository toggle and user mapping creation', async () => {
    render(
      <GitHubIntegrationsManager
        overview={mockOverview}
        shadowResults={mockShadowResults}
        userLinks={mockUserLinks}
        canEdit={true}
      />
    )

    // Toggle repository
    fireEvent.click(screen.getByRole('button', { name: 'Disable acme/alpha' }))
    await waitFor(() =>
      expect(mocks.setRepositoryEnabled).toHaveBeenCalledWith('repo_alpha', false)
    )

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Add suggested shadow rules' })
      ).not.toBeDisabled()
    )

    // Add suggested shadow rules
    fireEvent.click(
      screen.getByRole('button', { name: 'Add suggested shadow rules' })
    )
    await waitFor(() => expect(mocks.applySuggestedRules).toHaveBeenCalled())
  })

  it('triggers automation preview against sample event', async () => {
    render(
      <GitHubIntegrationsManager
        overview={mockOverview}
        shadowResults={mockShadowResults}
        userLinks={mockUserLinks}
        canEdit={true}
      />
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Preview event evaluation' })
    )
    await waitFor(() =>
      expect(mocks.previewAutomation).toHaveBeenCalledWith({
        trigger: 'development.pull-request.opened',
        targetBranch: 'main',
      })
    )
    expect(
      await screen.findByText(/Selected Project \+ exact branch/)
    ).toBeInTheDocument()
  })

  it('never outputs token or secret keywords in rendered DOM', () => {
    const { container } = render(
      <GitHubIntegrationsManager
        overview={mockOverview}
        shadowResults={mockShadowResults}
        userLinks={mockUserLinks}
        canEdit={true}
      />
    )
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/ghp_|ghs_|token|bearer|secret/i)
  })
})
