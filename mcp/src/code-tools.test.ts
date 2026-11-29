import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import * as handlers from './code-tools.js'
import type { Config } from './config.js'

const config: Config = {
  apiUrl: 'https://api.test',
  secretKey: 'test',
  organizationId: 'org1',
  defaultUserId: 'actor1',
  scopes: ['projects:write'],
}

const mockPr = {
  object: 'code-pull-request',
  id: 'cpr_1',
  tenantId: 'org1',
  repositoryId: 'repo_1',
  number: 42,
  url: 'https://github.com/org/repo/pull/42',
  title: 'Add feature',
  state: 'open',
  draft: false,
  author: { login: 'octocat', bot: false },
  authorLogin: 'octocat',
  baseBranch: 'main',
  headBranch: 'feat-branch',
  headSha: 'a'.repeat(40),
  mergeCommitSha: null,
  mergeable: true,
  mergeableState: 'clean',
  stats: { additions: 10, deletions: 2, changedFiles: 1 },
  commentCount: 0,
  latestActivityAt: 100,
  reviewState: 'APPROVED',
  reviewers: [],
  checksState: 'PASSING',
  checks: {
    state: 'PASSING',
    total: 2,
    pending: 0,
    failed: 0,
    headSha: 'a'.repeat(40),
    unresolved: [],
  },
  previews: [],
  openedAt: 100,
  closedAt: null,
  mergedAt: null,
  lastEventAt: 100,
  lastSyncedAt: 100,
  updatedAt: 100,
  provider: 'github' as const,
  repository: { id: 'repo_1', owner: 'org', name: 'repo' },
  verification: { state: 'not_required' },
  readiness: { state: 'ready', blockers: [], warnings: [] },
  merge: { enabled: true, available: true },
  stale: false,
  syncedAt: 100,
}

const operations = {
  pullRequestsByIssue: vi.fn(),
  createBranch: vi.fn(),
  reconcilePullRequest: vi.fn(),
  pullRequest: vi.fn(),
  listRepositories: vi.fn(),
}

const issueOperations = {
  retrieve: vi.fn(),
}

const client = {
  code: operations,
  issues: issueOperations,
} as unknown as ProjectsOperatorClient

beforeEach(() => {
  vi.resetAllMocks()
  operations.pullRequestsByIssue.mockResolvedValue({
    data: { data: [mockPr], has_more: false },
    error: null,
  })
  operations.createBranch.mockResolvedValue({
    data: {
      object: 'projects.issue-branch',
      name: 'proj-1-add-feature',
      base: 'main',
      url: 'https://github.com/org/repo/tree/proj-1-add-feature',
      repositoryId: 'repo_1',
    },
    error: null,
  })
  operations.reconcilePullRequest.mockResolvedValue({
    data: mockPr,
    error: null,
  })
  operations.pullRequest.mockResolvedValue({ data: mockPr, error: null })
  operations.listRepositories.mockResolvedValue({
    data: {
      data: [
        {
          object: 'code-repository',
          repositoryId: 'repo_1',
          githubRepositoryId: '12345',
          installationId: 'inst_1',
          fullName: 'org/repo',
          defaultBranch: 'main',
          isPrivate: true,
          isArchived: false,
          enabled: true,
          removedAt: null,
          installationState: 'active',
        },
      ],
      has_more: false,
    },
    error: null,
  })
  issueOperations.retrieve.mockResolvedValue({
    data: {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'Add feature',
      branchName: 'proj-1-add-feature',
    },
    error: null,
  })
})

describe('MCP Code tools', () => {
  it('code_pull_request.get retrieves PRs for an issue', async () => {
    const res = await handlers.handleCodePullRequestGet(client, config, {
      issueId: 'PROJ-1',
    })
    expect(res.isError).toBeFalsy()
    expect(operations.pullRequestsByIssue).toHaveBeenCalledWith(
      'org1',
      'PROJ-1'
    )
    expect(res.content[0]).toMatchObject({ type: 'text' })
    const text = (res.content[0] as { text: string }).text
    expect(text).toContain('#42 Add feature [open]')
    expect(text).toContain('Readiness: ready')
  })

  it('code_pull_request.get filters by PR number when supplied', async () => {
    const res = await handlers.handleCodePullRequestGet(client, config, {
      issueId: 'PROJ-1',
      number: 99,
    })
    expect(res.isError).toBeFalsy()
    const text = (res.content[0] as { text: string }).text
    expect(text).toBe('No pull requests linked.')
  })

  it('code_pull_request.get by repository serves stored data without reconciling', async () => {
    const res = await handlers.handleCodePullRequestGet(client, config, {
      repositoryId: 'repo_1',
      number: 42,
    })
    expect(res.isError).toBeFalsy()
    expect(operations.pullRequest).toHaveBeenCalledWith('org1', 'repo_1', 42)
    expect(operations.reconcilePullRequest).not.toHaveBeenCalled()
  })

  it('code_branch.get_name computes branch name for an issue', async () => {
    const res = await handlers.handleCodeBranchNameGet(client, config, {
      issueId: 'PROJ-1',
    })
    expect(res.isError).toBeFalsy()
    expect(issueOperations.retrieve).toHaveBeenCalledWith('org1', 'PROJ-1')
    const text = (res.content[0] as { text: string }).text
    expect(text).toBe('proj-1-add-feature')
  })

  it('code_branch.create creates branch and requires write scope', async () => {
    const denied = await handlers.handleCodeBranchCreate(
      client,
      { ...config, scopes: ['projects:read'] },
      { issueId: 'PROJ-1' }
    )
    expect(denied.isError).toBe(true)
    expect(operations.createBranch).not.toHaveBeenCalled()

    const allowed = await handlers.handleCodeBranchCreate(client, config, {
      issueId: 'PROJ-1',
    })
    expect(allowed.isError).toBeFalsy()
    expect(operations.createBranch).toHaveBeenCalledWith('org1', 'PROJ-1', {
      repositoryId: undefined,
    })
    const text = (allowed.content[0] as { text: string }).text
    expect(text).toContain('Created branch proj-1-add-feature')
  })

  it('code.reconcile reconciles PR and requires write scope', async () => {
    const denied = await handlers.handleCodeReconcile(
      client,
      { ...config, scopes: ['projects:read'] },
      { repositoryId: 'repo_1', number: 42 }
    )
    expect(denied.isError).toBe(true)
    expect(operations.reconcilePullRequest).not.toHaveBeenCalled()

    const allowed = await handlers.handleCodeReconcile(client, config, {
      repositoryId: 'repo_1',
      number: 42,
    })
    expect(allowed.isError).toBeFalsy()
    expect(operations.reconcilePullRequest).toHaveBeenCalledWith(
      'org1',
      'repo_1',
      42
    )
    const text = (allowed.content[0] as { text: string }).text
    expect(text).toContain('Reconciled PR #42')
  })

  it('github_repository.list lists repositories', async () => {
    const res = await handlers.handleGitHubRepositoriesList(client, config, {})
    expect(res.isError).toBeFalsy()
    expect(operations.listRepositories).toHaveBeenCalledWith('org1')
    const text = (res.content[0] as { text: string }).text
    expect(text).toContain('org/repo (repo_1) [enabled]')
  })

  it('never leaks tokens or credentials in outputs', async () => {
    const res = await handlers.handleGitHubRepositoriesList(client, config, {})
    const json = JSON.stringify(res)
    expect(json).not.toMatch(/token|secret|password|bearer/i)
  })

  it('declares correct MCP_TOOL_POLICY entries according to spec', async () => {
    const { MCP_TOOL_POLICY } = await import('./tool-policy.js')
    expect(MCP_TOOL_POLICY['code_pull_request.get']?.capability).toBe(
      'issue.read'
    )
    expect(MCP_TOOL_POLICY['code_branch.get_name']?.capability).toBe(
      'issue.read'
    )
    expect(MCP_TOOL_POLICY['github_repository.list']?.capability).toBe(
      'projects.read'
    )
    expect(MCP_TOOL_POLICY['code_branch.create']?.capability).toBe(
      'issue.update'
    )
    expect(MCP_TOOL_POLICY['code.reconcile']?.capability).toBe('run.update')
    expect(MCP_TOOL_POLICY.code_merge).toBeUndefined()
    expect(MCP_TOOL_POLICY.pull_request_merge).toBeUndefined()
  })
})
