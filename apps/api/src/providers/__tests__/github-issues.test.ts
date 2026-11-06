import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('jose', () => ({
  importPKCS8: vi.fn().mockResolvedValue({}),
  SignJWT: class {
    setProtectedHeader() {
      return this
    }
    setIssuer() {
      return this
    }
    setIssuedAt() {
      return this
    }
    setExpirationTime() {
      return this
    }
    sign() {
      return Promise.resolve('app-jwt')
    }
  },
}))
import {
  createGitHubIssueProvider,
  observeGitHubPullRequest,
  GitHubProviderError,
} from '../github/github-issues.js'
const fetchMock = vi.fn()
describe('PR change-set observation', () => {
  it.each([false, true])(
    'verifies both ends of the file-list observation (moving head: %s)',
    async (moving) => {
      const head = 'a'.repeat(40)
      const base = 'b'.repeat(40)
      fetchMock
        .mockResolvedValueOnce(
          response({
            token: 'installation-token',
            permissions: { issues: 'read' },
          })
        )
        .mockResolvedValueOnce(
          response({ id: 88, full_name: 'org/repo', default_branch: 'main' })
        )
        .mockResolvedValueOnce(
          response({
            head: { sha: head, ref: 'feature/docs' },
            base: { sha: base, ref: 'main' },
          })
        )
        .mockResolvedValueOnce(
          response([
            {
              filename: 'new.ts',
              previous_filename: 'old.ts',
              status: 'renamed',
              changes: 0,
            },
          ])
        )
        .mockResolvedValueOnce(
          response({
            head: {
              sha: moving ? 'c'.repeat(40) : head,
              ref: 'feature/docs',
            },
            base: { sha: base, ref: 'main' },
          })
        )
      const result = observeGitHubPullRequest(
        { installationId: '7', githubRepositoryId: '88', fullName: 'org/repo' },
        12,
        new AbortController().signal
      )
      if (moving)
        await expect(result).rejects.toMatchObject({
          code: 'projects/github-unavailable',
        })
      else
        expect(await result).toEqual({
          headRevision: head,
          headBranch: 'feature/docs',
          baseRevision: base,
          baseBranch: 'main',
          paths: [{ path: 'new.ts', oldPath: 'old.ts', status: 'renamed' }],
        })
    }
  )

  it('rejects a branch move even when both commit SHAs are unchanged', async () => {
    const head = 'a'.repeat(40)
    const base = 'b'.repeat(40)
    fetchMock
      .mockResolvedValueOnce(
        response({
          token: 'installation-token',
          permissions: { issues: 'read' },
        })
      )
      .mockResolvedValueOnce(
        response({ id: 88, full_name: 'org/repo', default_branch: 'main' })
      )
      .mockResolvedValueOnce(
        response({
          head: { sha: head, ref: 'feature/old' },
          base: { sha: base, ref: 'main' },
        })
      )
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(
        response({
          head: { sha: head, ref: 'feature/new' },
          base: { sha: base, ref: 'main' },
        })
      )

    await expect(
      observeGitHubPullRequest(
        {
          installationId: '7',
          githubRepositoryId: '88',
          fullName: 'org/repo',
        },
        12,
        new AbortController().signal
      )
    ).rejects.toMatchObject({ code: 'projects/github-unavailable' })
  })
})
const rawIssue = {
  id: 900,
  number: 42,
  node_id: 'node900',
  title: 'Invoice totals are incorrect',
  body: 'Formal content',
  state: 'open',
  html_url: 'https://github.com/org/repo/issues/42',
  updated_at: '2026-10-03T00:00:00Z',
  labels: [{ name: 'area:books' }],
  type: { id: 1, node_id: 'type1', name: 'Bug' },
}
const response = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers })
function setup(permission = 'write', typesStatus = 200) {
  fetchMock
    .mockResolvedValueOnce(
      response({
        token: 'installation-token',
        permissions: { issues: permission },
      })
    )
    .mockResolvedValueOnce(
      response({ id: 88, full_name: 'org/repo', default_branch: 'main' })
    )
    .mockResolvedValueOnce(
      response(
        typesStatus === 200 ? [{ id: 1, node_id: 'type1', name: 'Bug' }] : {},
        typesStatus
      )
    )
  return createGitHubIssueProvider({
    installationId: '7',
    githubRepositoryId: '88',
  })
}
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('PROJECTS_GITHUB_APP_ID', '1')
  vi.stubEnv('PROJECTS_GITHUB_APP_PRIVATE_KEY', 'test-key')
  fetchMock.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
describe('GitHub App issue provider', () => {
  it('scopes installation credentials to the stable authorized repository', async () => {
    const provider = await setup()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      repository_ids: [88],
    })
    expect(provider.repository.issueTypes).toEqual([
      { id: 'type1', name: 'Bug' },
    ])
    expect(provider.repository.capabilities.issueFields.write).toBe(false)
    expect(JSON.stringify(provider.repository)).not.toContain(
      'installation-token'
    )
  })
  it('normalizes read results and retains native identity', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(response(rawIssue))
    expect(await provider.getIssue(42)).toMatchObject({
      externalId: '900',
      number: 42,
      nodeId: 'node900',
      repositoryId: '88',
      typeId: 'type1',
      updatedAt: 1790985600,
    })
  })
  it('searches both open and closed issues and excludes pull requests', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(
      response({
        items: [
          { ...rawIssue, state: 'closed' },
          { ...rawIssue, pull_request: {} },
        ],
      })
    )
    expect(await provider.searchIssues('Invoice totals "bad"')).toHaveLength(1)
    const url = decodeURIComponent(fetchMock.mock.calls.at(-1)![0])
    expect(url).toContain('repo:org/repo is:issue in:title')
    expect(url).not.toContain('is:open')
  })
  it('creates formal content without raw response types or credentials', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(response(rawIssue))
    expect(
      (
        await provider.createIssue(
          'Invoice totals are incorrect',
          'Formal content'
        )
      ).externalId
    ).toBe('900')
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({
      title: 'Invoice totals are incorrect',
      body: 'Formal content',
    })
  })
  it('updates native type, fields owned by intent, and explicit close state', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(response({ ...rawIssue, state: 'closed' }))
    expect(
      (await provider.updateIssue(42, { type: 'Bug', state: 'closed' })).state
    ).toBe('closed')
    expect(fetchMock.mock.calls.at(-1)![1].method).toBe('PATCH')
  })
  it('recovers hidden token from a closed issue without eventually indexed search', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(
      response([
        {
          ...rawIssue,
          state: 'closed',
          body: '<!-- 876-projects-publication: extpub_abc12345; schema=1 -->',
        },
      ])
    )
    expect(
      (await provider.recoverPublication('extpub_abc12345', 1790985600))?.number
    ).toBe(42)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('state=all&since=')
  })
  it('refuses recovery with more than one matching remote identity', async () => {
    const provider = await setup()
    const item = {
      ...rawIssue,
      body: '<!-- 876-projects-publication: extpub_abc12345; schema=1 -->',
    }
    fetchMock.mockResolvedValueOnce(response([item, { ...item, id: 901 }]))
    await expect(
      provider.recoverPublication('extpub_abc12345', 1790985600)
    ).rejects.toMatchObject({ code: 'projects/github-publication-conflict' })
  })
  it('degrades native types independently when permission is unavailable', async () => {
    const provider = await setup('write', 403)
    expect(provider.repository.capabilities).toMatchObject({
      issues: { write: true },
      issueTypes: { read: false, write: false },
    })
    fetchMock.mockResolvedValueOnce(response(rawIssue))
    expect((await provider.createIssue('Title', 'Body')).number).toBe(42)
  })
  it('prevents writes with read-only installation permission', async () => {
    const provider = await setup('read')
    await expect(provider.createIssue('Title', 'Body')).rejects.toMatchObject({
      code: 'projects/github-permission-required',
      resultUnknown: false,
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it.each([
    [403, 'projects/github-permission-required'],
    [404, 'projects/github-issue-not-found'],
    [422, 'projects/github-validation-failed'],
    [429, 'projects/github-rate-limited'],
    [500, 'projects/github-unavailable'],
  ])(
    'normalizes status %i without leaking remote details',
    async (status, code) => {
      const provider = await setup()
      fetchMock.mockResolvedValueOnce(
        response({ message: 'secret remote diagnostics' }, status)
      )
      const error = await provider.getIssue(42).catch((error: unknown) => error)
      expect(error).toBeInstanceOf(GitHubProviderError)
      expect(error).toMatchObject({ code })
      expect(String(error)).not.toContain('secret remote diagnostics')
    }
  )
  it('marks timed-out creation as ambiguous but definitive validation rejection as safe', async () => {
    const provider = await setup()
    fetchMock.mockRejectedValueOnce(new Error('timeout secret'))
    await expect(provider.createIssue('Title', 'Body')).rejects.toMatchObject({
      resultUnknown: true,
    })
    fetchMock.mockResolvedValueOnce(response({}, 422))
    await expect(provider.createIssue('Title', 'Body')).rejects.toMatchObject({
      resultUnknown: false,
    })
  })
  it('marks malformed successful creation as ambiguous', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(response({ id: 900 }))
    await expect(provider.createIssue('Title', 'Body')).rejects.toMatchObject({
      code: 'projects/github-invalid-response',
      resultUnknown: true,
    })
  })
  it('rejects a pull request where an issue was requested', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(response({ ...rawIssue, pull_request: {} }))
    await expect(provider.getIssue(42)).rejects.toMatchObject({
      code: 'projects/github-validation-failed',
    })
  })
  it('fails before external calls when App credentials are missing', async () => {
    vi.stubEnv('PROJECTS_GITHUB_APP_ID', '')
    await expect(
      createGitHubIssueProvider({
        installationId: '7',
        githubRepositoryId: '88',
      })
    ).rejects.toMatchObject({ code: 'projects/github-not-configured' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('lists pull request files with rename and status normalization', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(
      response([
        { filename: 'apps/a/new.ts', status: 'added' },
        { filename: 'apps/a/gone.ts', status: 'removed' },
        {
          filename: 'apps/a/renamed.ts',
          status: 'renamed',
          previous_filename: 'apps/a/original.ts',
          changes: 0,
        },
        {
          filename: 'apps/a/edited-rename.ts',
          status: 'renamed',
          previous_filename: 'apps/a/edited-original.ts',
          changes: 3,
        },
        { filename: 'apps/a/touched.ts', status: 'modified' },
        { filename: 'apps/a/odd.ts', status: 'changed' },
      ])
    )
    expect(await provider.listPullRequestFiles(832)).toEqual([
      { path: 'apps/a/new.ts', status: 'added' },
      { path: 'apps/a/gone.ts', status: 'deleted' },
      {
        path: 'apps/a/renamed.ts',
        oldPath: 'apps/a/original.ts',
        status: 'renamed',
      },
      {
        path: 'apps/a/edited-rename.ts',
        oldPath: 'apps/a/edited-original.ts',
        status: 'renamed-edited',
      },
      { path: 'apps/a/touched.ts', status: 'modified' },
      // Unknown GitHub statuses resolve as modified so impact review
      // sees the path instead of hiding it.
      { path: 'apps/a/odd.ts', status: 'modified' },
    ])
    expect(fetchMock.mock.calls.at(-1)![0]).toContain(
      '/repos/org/repo/pulls/832/files?per_page=100&page=1'
    )
  })
  it('fails closed when a renamed file has no change count', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(
      response([
        {
          filename: 'apps/a/new.ts',
          status: 'renamed',
          previous_filename: 'apps/a/old.ts',
        },
      ])
    )
    await expect(provider.listPullRequestFiles(833)).rejects.toMatchObject({
      code: 'projects/github-invalid-response',
    })
  })

  it('fails closed when a renamed file has no previous path', async () => {
    const provider = await setup()
    fetchMock.mockResolvedValueOnce(
      response([{ filename: 'new.ts', status: 'renamed', changes: 0 }])
    )
    await expect(provider.listPullRequestFiles(12)).rejects.toMatchObject({
      code: 'projects/github-invalid-response',
    })
  })
  it('paginates pull request files across full pages', async () => {
    const provider = await setup()
    const page = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        filename: `apps/a/${prefix}-${index}.ts`,
        status: 'modified',
      }))
    fetchMock.mockResolvedValueOnce(response(page('p1', 100)))
    fetchMock.mockResolvedValueOnce(response(page('p2', 3)))
    const files = await provider.listPullRequestFiles(832)
    expect(files).toHaveLength(103)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('page=2')
  })
  it('fails closed at the documented file ceiling instead of truncating', async () => {
    const provider = await setup()
    const full = Array.from({ length: 100 }, (_, index) => ({
      filename: `apps/a/file-${index}.ts`,
      status: 'modified',
    }))
    for (let page = 0; page < 30; page++)
      fetchMock.mockResolvedValueOnce(response(full))
    fetchMock.mockResolvedValueOnce(response([]))
    await expect(provider.listPullRequestFiles(832)).rejects.toMatchObject({
      code: 'projects/github-invalid-response',
    })
  })
  it('rejects invalid pull request numbers and malformed file entries', async () => {
    const provider = await setup()
    const calls = fetchMock.mock.calls.length
    await expect(provider.listPullRequestFiles(0)).rejects.toMatchObject({
      code: 'projects/github-validation-failed',
    })
    await expect(provider.listPullRequestFiles(-5)).rejects.toMatchObject({
      code: 'projects/github-validation-failed',
    })
    expect(fetchMock.mock.calls.length).toBe(calls)
    fetchMock.mockResolvedValueOnce(response([{ filename: 42 }]))
    await expect(provider.listPullRequestFiles(832)).rejects.toMatchObject({
      code: 'projects/github-invalid-response',
    })
  })
})
