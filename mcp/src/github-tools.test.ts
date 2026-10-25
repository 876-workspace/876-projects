import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import * as handlers from './github-tools.js'
import type { Config } from './config.js'
const config: Config = {
  apiUrl: 'https://api.test',
  secretKey: 'test',
  organizationId: 'org1',
  defaultUserId: 'actor1',
  scopes: ['projects:write'],
}
const operations = {
  preview: vi.fn(),
  publish: vi.fn(),
  link: vi.fn(),
  retrieve: vi.fn(),
  refresh: vi.fn(),
  update: vi.fn(),
  del: vi.fn(),
}
const client = {
  externalWorkItems: operations,
} as unknown as ProjectsOperatorClient
const document = {
  type: 'feature' as const,
  title: 'Add exports',
  summary: 'Export invoices.',
}
const ref = { issueId: 'PROJ-1', externalLinkId: 'extwi_1' }
const link = {
  repository: 'org/repo',
  externalNumber: 42,
  externalState: 'closed',
}
beforeEach(() => {
  vi.resetAllMocks()
  operations.preview.mockResolvedValue({
    data: {
      repository: { name: 'org/repo' },
      githubType: 'Feature',
      title: document.title,
      body: 'Formal body',
    },
    error: null,
  })
  operations.publish.mockResolvedValue({
    data: { link, warnings: [], recovered: true },
    error: null,
  })
  operations.link.mockResolvedValue({ data: link, error: null })
  operations.retrieve.mockResolvedValue({
    data: {
      workItem: { status: 'in-progress' },
      externalIssue: { repository: 'org/repo', number: 42, state: 'closed' },
      syncStatus: 'current',
    },
    error: null,
  })
  operations.refresh.mockResolvedValue({ data: link, error: null })
  operations.update.mockResolvedValue({
    data: { link, warnings: [] },
    error: null,
  })
  operations.del.mockResolvedValue({
    data: { object: 'external-work-item-link', id: 'extwi_1', deleted: true },
    error: null,
  })
})
describe('Projects-aware GitHub MCP tools', () => {
  const writes = [
    [
      'publish',
      handlers.handleGitHubIssuePublish,
      { issueId: 'PROJ-1', document },
    ],
    [
      'link',
      handlers.handleGitHubIssueLink,
      { issueId: 'PROJ-1', repositoryId: 'repo1', githubIssueNumber: 42 },
    ],
    ['refresh', handlers.handleGitHubIssueRefresh, ref],
    [
      'update',
      handlers.handleGitHubIssueUpdate,
      { ...ref, document, expectedRemoteBodyHash: 'a'.repeat(64) },
    ],
    ['del', handlers.handleGitHubIssueUnlink, ref],
  ] as const
  it.each(writes)(
    'requires write scope for %s before invoking any transport',
    async (_name, handler, args) => {
      const result = await handler(
        client,
        { ...config, scopes: ['projects:read'] },
        args
      )
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/write-scope-required')
      expect(
        Object.values(operations).some(
          (operation) => operation.mock.calls.length
        )
      ).toBe(false)
    }
  )
  it.each(writes)(
    'dispatches valid %s with configured organization and actor',
    async (name, handler, args) => {
      expect((await handler(client, config, args)).isError).not.toBe(true)
      expect(operations[name]).toHaveBeenCalled()
      expect(operations[name].mock.calls[0][0]).toBe('org1')
      expect(JSON.stringify(operations[name].mock.calls[0])).toContain('actor1')
    }
  )
  it('allows preview and get with read scope while preserving separate lifecycle records', async () => {
    expect(
      (
        await handlers.handleGitHubIssuePreview(
          client,
          { ...config, scopes: [] },
          { issueId: 'PROJ-1', document }
        )
      ).isError
    ).not.toBe(true)
    const result = await handlers.handleGitHubIssueGet(
      client,
      { ...config, scopes: [] },
      ref
    )
    expect(result.structuredContent).toMatchObject({
      workItem: { status: 'in-progress' },
      externalIssue: { state: 'closed' },
    })
    expect(operations.publish).not.toHaveBeenCalled()
  })
  it('rejects supplied identity metadata and invalid hashes', async () => {
    expect(
      (
        await handlers.handleGitHubIssueLink(client, config, {
          issueId: 'PROJ-1',
          repositoryId: 'repo1',
          githubIssueNumber: 42,
          state: 'closed',
        })
      ).isError
    ).toBe(true)
    expect(
      (
        await handlers.handleGitHubIssueUpdate(client, config, {
          ...ref,
          document,
          expectedRemoteBodyHash: 'wrong',
        })
      ).isError
    ).toBe(true)
    expect(operations.link).not.toHaveBeenCalled()
    expect(operations.update).not.toHaveBeenCalled()
  })
  it('returns normalized provider errors rather than credential details', async () => {
    operations.publish.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/github-publication-pending',
        message: 'Recover the existing publication before retrying.',
      },
    })
    const result = await handlers.handleGitHubIssuePublish(client, config, {
      issueId: 'PROJ-1',
      document,
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).toContain(
      'projects/github-publication-pending'
    )
    expect(JSON.stringify(result)).not.toContain(config.secretKey)
  })
  it.each([
    handlers.handleGitHubIssuePreview,
    handlers.handleGitHubIssuePublish,
    handlers.handleGitHubIssueLink,
    handlers.handleGitHubIssueGet,
    handlers.handleGitHubIssueRefresh,
    handlers.handleGitHubIssueUpdate,
    handlers.handleGitHubIssueUnlink,
  ])(
    'validates every tool input without echoing submitted secrets',
    async (handler) => {
      const result = await handler(client, config, { secret: 'private-secret' })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).not.toContain('private-secret')
    }
  )
})
