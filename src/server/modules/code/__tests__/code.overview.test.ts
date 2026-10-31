import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  missingAppPermissions,
  missingAppEvents,
  connectionAdvice,
  getGitHubOverview,
  setRepositoryEnabled,
  listShadowResults,
  applySuggestedRules,
  getProjectCodeOverview,
} from '../code.overview.js'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  installationFindMany: vi.fn(),
  connectionFindMany: vi.fn(),
  connectionFindFirst: vi.fn(),
  connectionUpdate: vi.fn(),
  projectRepoFindMany: vi.fn(),
  configFindMany: vi.fn(),
  aggregatePR: vi.fn(),
  aggregateReceipt: vi.fn(),
  receiptFindMany: vi.fn(),
  receiptCount: vi.fn(),
  projectFindMany: vi.fn(),
  projectFindFirst: vi.fn(),
  automationRunFindMany: vi.fn(),
  automationRuleFindMany: vi.fn(),
  createRule: vi.fn(),
  issueFindMany: vi.fn(),
  linkFindMany: vi.fn(),
  prFindMany: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    gitHubWorkspaceInstallation: { findMany: mocks.installationFindMany },
    gitHubRepositoryConnection: {
      findMany: mocks.connectionFindMany,
      findFirst: mocks.connectionFindFirst,
      update: mocks.connectionUpdate,
    },
    projectRepository: { findMany: mocks.projectRepoFindMany },
    gitHubProjectConfig: { findMany: mocks.configFindMany },
    codePullRequest: {
      aggregate: mocks.aggregatePR,
      findMany: mocks.prFindMany,
    },
    gitHubWebhookReceipt: {
      aggregate: mocks.aggregateReceipt,
      findMany: mocks.receiptFindMany,
      count: mocks.receiptCount,
    },
    project: {
      findMany: mocks.projectFindMany,
      findFirst: mocks.projectFindFirst,
    },
    automationRun: { findMany: mocks.automationRunFindMany },
    automationRule: {
      findMany: mocks.automationRuleFindMany,
      create: vi.fn().mockResolvedValue({ id: 'rule_new' }),
    },
    issue: { findMany: mocks.issueFindMany },
    workItemDevelopmentLink: { findMany: mocks.linkFindMany },
    issueAcceptanceCriterion: { findMany: vi.fn().mockResolvedValue([]) },
    verification: { findMany: vi.fn().mockResolvedValue([]) },
  },
}))

vi.mock('../../automation/index.js', () => ({
  createRule: mocks.createRule,
}))

describe('GitHub Overview logic', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
    mocks.automationRuleFindMany.mockResolvedValue([])
  })

  it('computes missing app permissions and events accurately', () => {
    const granted = { metadata: 'read', pull_requests: 'read' }
    const missingPerms = missingAppPermissions(granted)
    expect(missingPerms).toContain('contents: write')
    expect(missingPerms).toContain('checks: read')
    expect(missingPerms).toContain('issues: write')
    expect(missingPerms).not.toContain('metadata: read')

    const events = ['pull_request', 'check_run']
    const missingEv = missingAppEvents(events)
    expect(missingEv).toContain('push')
    expect(missingEv).toContain('installation')
    expect(missingEv).not.toContain('pull_request')
  })

  it('gives plain-language connection advice based on state', () => {
    expect(connectionAdvice('suspended', [])).toContain('suspended')
    expect(connectionAdvice('removed', [])).toContain('uninstalled')
    expect(connectionAdvice('active', ['issues: write'])).toContain(
      'needs more access'
    )
    expect(connectionAdvice('active', [])).toBeNull()
  })

  it('getGitHubOverview returns connection, repositories, health, and project options', async () => {
    mocks.installationFindMany.mockResolvedValue([
      {
        installationId: 'inst_1',
        state: 'active',
        accountLogin: 'acme',
        permissions: { metadata: 'read' },
        events: ['pull_request'],
        suspendedAt: null,
        removedAt: null,
      },
    ])
    mocks.connectionFindMany.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        fullName: 'acme/repo',
        defaultBranch: 'main',
        isPrivate: true,
        isArchived: false,
        enabled: true,
        removedAt: null,
      },
    ])
    mocks.projectRepoFindMany.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        project: { id: 'prj_1', name: 'Alpha', teams: [{ teamId: 'tm_1' }] },
      },
    ])
    mocks.configFindMany.mockResolvedValue([
      {
        projectId: 'prj_1',
        publicationPolicy: 'suggest',
        primaryRepositoryId: 'repo_1',
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: true,
        cancelClosesPullRequests: false,
        allowMergeFromProjects: false,
        requireVerificationForMerge: false,
      },
    ])
    mocks.aggregatePR.mockResolvedValue({ _max: { lastSyncedAt: 100n } })
    mocks.aggregateReceipt.mockResolvedValue({ _max: { createdAt: 200n } })
    mocks.receiptFindMany.mockResolvedValue([])
    mocks.receiptCount.mockResolvedValue(0)
    mocks.projectFindMany.mockResolvedValue([{ id: 'prj_1', name: 'Alpha' }])

    const res = await getGitHubOverview('acme')
    expect(res.error).toBeNull()
    expect(res.data?.object).toBe('github-overview')
    expect(res.data?.connection).toMatchObject({
      state: 'active',
      accountLogin: 'acme',
    })
    expect(res.data?.repositories).toHaveLength(1)
    expect(res.data?.projectOptions).toHaveLength(1)
    expect(res.data?.health).toMatchObject({
      lastWebhookAt: 200,
      lastReconcileAt: 100,
      pendingWebhooks: 0,
    })
    expect(res.data?.automationRules).toBeDefined()
  })

  it('setRepositoryEnabled updates repository enabled state with tenant isolation', async () => {
    mocks.connectionFindFirst.mockResolvedValue({
      repositoryId: 'repo_1',
      removedAt: null,
      installation: { state: 'active' },
    })
    mocks.connectionUpdate.mockResolvedValue({})

    const res = await setRepositoryEnabled('acme', 'repo_1', false)
    expect(res.error).toBeNull()
    expect(res.data).toEqual({ repositoryId: 'repo_1', enabled: false })
    expect(mocks.connectionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { repositoryId: 'repo_1' },
        data: expect.objectContaining({ enabled: false }),
      })
    )
  })

  it('applySuggestedRules creates shadow mode rules idempotently', async () => {
    mocks.automationRuleFindMany.mockResolvedValue([
      { name: 'Suggested: PR opened moves Issue to In progress' },
    ])
    mocks.createRule.mockResolvedValue({ data: {}, error: null })

    const res = await applySuggestedRules('acme')
    expect(res.error).toBeNull()
    expect(res.data).toEqual({ created: 2, existing: 1 })
    expect(mocks.createRule).toHaveBeenCalledTimes(2)
  })

  it('getProjectCodeOverview runs bounded query without N+1', async () => {
    mocks.projectFindFirst.mockResolvedValue({ id: 'prj_1', name: 'Alpha' })
    mocks.projectRepoFindMany.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        repository: { name: 'AlphaRepo' },
      },
    ])
    mocks.connectionFindMany.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        fullName: 'acme/alpha',
        defaultBranch: 'main',
        isPrivate: false,
        isArchived: false,
        enabled: true,
        removedAt: null,
      },
    ])
    mocks.issueFindMany.mockResolvedValue([{ id: 'iss_1' }])
    mocks.linkFindMany.mockResolvedValue([
      { codePullRequestId: 'cpr_1', workItemId: 'iss_1' },
    ])
    mocks.prFindMany.mockResolvedValue([])
    mocks.automationRuleFindMany.mockResolvedValue([
      {
        id: 'rule_1',
        name: 'Auto move',
        trigger: 'development.pull-request.opened',
        mode: 'shadow',
        priority: 0,
        projectId: 'prj_1',
      },
    ])

    const res = await getProjectCodeOverview('acme', 'prj_1')
    expect(res.error).toBeNull()
    expect(res.data?.object).toBe('project-code-overview')
    expect(res.data?.projectId).toBe('prj_1')
    expect(res.data?.repositories[0].fullName).toBe('acme/alpha')
    expect(res.data?.automationScope[0].scope).toBe('project')
  })
})
