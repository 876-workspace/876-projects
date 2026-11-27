import { createHmac } from 'node:crypto'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  pending: vi.fn(),
  claim: vi.fn(),
  complete: vi.fn(),
  retry: vi.fn(),
  connections: vi.fn(),
  getInstallation: vi.fn(),
  updateInstallation: vi.fn(),
  disable: vi.fn(),
  updateRepos: vi.fn(),
  updateName: vi.fn(),
  applyReview: vi.fn(),
  applyCheck: vi.fn(),
  applyPreview: vi.fn(),
  applyComment: vi.fn(),
  findPullRequest: vi.fn(),
  upsertPullRequest: vi.fn(),
  rewrite: vi.fn(),
  attach: vi.fn(),
  link: vi.fn(),
  linkDeployment: vi.fn(),
  executeSmart: vi.fn(),
}))
vi.mock('../code.notifications.js', () => ({
  notifyPullRequestEvents: vi.fn(),
  notifyIntegrationDisconnected: vi.fn(),
}))
vi.mock('../code.check-evidence.js', () => ({
  recordCheckEvidence: vi.fn(),
}))
vi.mock('../code.repository.js', () => ({
  enqueueWebhook: mocks.enqueue,
  pendingWebhooks: mocks.pending,
  claimWebhook: mocks.claim,
  completeWebhook: mocks.complete,
  retryWebhook: mocks.retry,
  webhookConnections: mocks.connections,
  getInstallation: mocks.getInstallation,
  updateInstallation: mocks.updateInstallation,
  disableInstallationConnections: mocks.disable,
  updateRepositoryConnections: mocks.updateRepos,
  updateConnectionName: mocks.updateName,
  applyReview: mocks.applyReview,
  applyCheck: mocks.applyCheck,
  applyPreview: mocks.applyPreview,
  applyComment: mocks.applyComment,
  findPullRequest: mocks.findPullRequest,
  upsertPullRequest: mocks.upsertPullRequest,
  purgeReceipts: vi.fn(),
}))
vi.mock('../../development-links/index.js', async (original) => ({
  ...(await original<typeof import('../../development-links/index.js')>()),
  rewriteGitHubLinkUrls: mocks.rewrite,
  attachCodePullRequestToLinks: mocks.attach,
  linkGitHubDevelopmentObject: mocks.link,
  linkDeploymentToPullRequestIssues: mocks.linkDeployment,
  executeSmartCommitsForPush: mocks.executeSmart,
  emitPullRequestTriggers: vi.fn().mockResolvedValue(0),
}))

import { createGitHubWebhookRouter } from '../code.routes.js'

const sign = (value: string) =>
  'sha256=' + createHmac('sha256', 'webhook-secret').update(value).digest('hex')
const cron = 'Bearer ' + 'cron-' + 'secret'

async function serve<T>(run: (base: string) => Promise<T>) {
  const app = express()
  app.use(express.raw({ type: 'application/json', limit: '5mb' }))
  app.use(createGitHubWebhookRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  try {
    return await run(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
const send = (event: string, payload: unknown, delivery = 'd-1') => {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return serve(async (base) => {
    const response = await fetch(`${base}/webhooks/github`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': event,
        'x-github-delivery': delivery,
        'x-hub-signature-256': sign(body),
      },
      body,
    })
    return response.status
  })
}
const process = (receipt: Record<string, unknown>) => {
  mocks.pending.mockResolvedValue([
    {
      deliveryId: 'r-1',
      installationId: '7',
      githubRepositoryId: '88',
      externalId: 'x',
      attempts: 0,
      ...receipt,
    },
  ])
  return serve((base) =>
    fetch(`${base}/internal/github/webhooks/process`, {
      headers: { authorization: cron },
    }).then((response) => response.status)
  )
}
const base = { installation: { id: 7 }, repository: { id: 88 } }
const connection = {
  tenantId: 't1',
  repositoryId: 'repo1',
  fullName: 'org/repo',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('PROJECTS_GITHUB_WEBHOOK_SECRET', 'webhook-secret')
  vi.stubEnv('CRON_SECRET', 'cron-secret')
  mocks.claim.mockResolvedValue(true)
  mocks.applyCheck.mockResolvedValue([])
  mocks.applyReview.mockResolvedValue({ previous: {} })
  mocks.connections.mockResolvedValue([connection])
  mocks.getInstallation.mockResolvedValue({ installationId: '7' })
})
afterEach(() => vi.unstubAllEnvs())

describe('ingress contract', () => {
  it('acknowledges unknown events with 202 and no receipt', async () => {
    expect(await send('star', base)).toBe(202)
    expect(await send('ping', { zen: 'x' })).toBe(202)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('rejects oversized payloads and malformed JSON of known events', async () => {
    const huge = JSON.stringify({ ...base, pad: 'x'.repeat(4 * 1024 * 1024) })
    expect(await send('issues', huge)).toBe(413)
    expect(await send('check_run', '{"check_run":')).toBe(400)
    expect(await send('check_run', base)).toBe(400)
    expect(await send('installation_repositories', { action: 'x' })).toBe(400)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('queues installation events with only structured facts', async () => {
    expect(
      await send('installation', {
        action: 'suspend',
        installation: {
          id: 7,
          permissions: { checks: 'read' },
          events: ['push'],
          suspended_at: '2026-10-31T10:00:00Z',
          account: { login: 'secret-org' },
        },
      })
    ).toBe(202)
    const call = mocks.enqueue.mock.calls[0]
    expect(call?.slice(0, 4)).toEqual(['d-1', '7', '0', 'suspend'])
    expect(call?.[5]).toBe('installation')
    expect(JSON.stringify(call?.[4])).not.toContain('secret-org')
  })

  it('queues review verdicts without review text', async () => {
    expect(
      await send('pull_request_review', {
        ...base,
        action: 'submitted',
        review: {
          id: 5,
          body: 'private review text',
          user: { login: 'reviewer', id: 3, type: 'User' },
          state: 'approved',
          submitted_at: '2026-10-31T10:00:00Z',
        },
        pull_request: { number: 9, body: 'private pr body' },
      })
    ).toBe(202)
    const call = mocks.enqueue.mock.calls[0]
    expect(call?.[5]).toBe('pull-request-review')
    const text = JSON.stringify(call?.[4])
    expect(text).not.toContain('private')
    expect(call?.[4]).toMatchObject({
      pullRequestNumber: 9,
      review: { login: 'reviewer', state: 'APPROVED', bot: false },
    })
  })

  it('keeps non-preview deployments for development links with a validated URL', async () => {
    const deployment = (url: string) => ({
      ...base,
      deployment: { id: 1, sha: 'a'.repeat(40), environment: 'Preview' },
      deployment_status: { state: 'success', environment_url: url },
    })
    const stored = async (url: string) => {
      mocks.enqueue.mockClear()
      expect(await send('deployment_status', deployment(url))).toBe(202)
      return mocks.enqueue.mock.calls[0]?.[4] as {
        deployment: { provider: string | null; url: string | null; linkUrl: string | null }
      }
    }
    expect((await stored('https://x.vercel.app')).deployment).toMatchObject({
      provider: 'vercel',
      url: 'https://x.vercel.app/',
      linkUrl: 'https://x.vercel.app/',
    })
    // Not a preview host: no preview fields, but the link survives. Query strings are dropped.
    expect((await stored('https://deploy.example.com/app?token=abc')).deployment).toMatchObject({
      provider: null,
      url: null,
      linkUrl: 'https://deploy.example.com/app',
    })
    // Plain http and embedded credentials are never stored as a URL.
    expect((await stored('http://deploy.example.com')).deployment.linkUrl).toBeNull()
    expect((await stored('https://user:pw@deploy.example.com')).deployment.linkUrl).toBeNull()

    // Unknown GitHub deployment states are ignored at ingress instead of failing DB CHECKs.
    mocks.enqueue.mockClear()
    expect(
      await send('deployment_status', {
        ...base,
        deployment: { id: 2, sha: 'a'.repeat(40), environment: 'Preview' },
        deployment_status: {
          state: 'unknown-future-state',
          environment_url: 'https://x.vercel.app',
        },
      })
    ).toBe(204)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('does not touch the preview row for a non-preview deployment, but still links it', async () => {
    const deployment = {
      deploymentId: '1',
      sha: 'a'.repeat(40),
      environment: 'production',
      state: 'success',
      provider: null,
      url: null,
      linkUrl: 'https://deploy.example.com/app',
      updatedAt: 100,
    }
    mocks.linkDeployment.mockResolvedValue(1)
    await process({ eventKind: 'deployment-status', payload: { deployment } })
    expect(mocks.applyPreview).not.toHaveBeenCalled()
    expect(mocks.linkDeployment).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ linkUrl: 'https://deploy.example.com/app' })
    )

    mocks.applyPreview.mockResolvedValue(1)
    const preview = { ...deployment, provider: 'vercel', url: 'https://x.vercel.app/', linkUrl: 'https://x.vercel.app/' }
    await process({ eventKind: 'deployment-status', payload: { deployment: preview } })
    expect(mocks.applyPreview).toHaveBeenCalledTimes(1)
  })

  it('never lets the pusher stand in for the commit author', async () => {
    const push = (commit: Record<string, unknown>) => ({
      ...base,
      ref: 'refs/heads/main',
      deleted: false,
      sender: { id: 555 },
      commits: [{ id: 'a'.repeat(40), url: 'https://github.com/org/repo/commit/a', message: 'PROJ-1 #done', ...commit }],
    })
    const queuedCommit = async (commit: Record<string, unknown>) => {
      mocks.enqueue.mockClear()
      expect(await send('push', push(commit))).toBe(202)
      const payload = mocks.enqueue.mock.calls[0]?.[4] as {
        commits: Array<Record<string, unknown>>
        pusherGithubUserId?: string
      }
      return { commit: payload.commits[0]!, pusher: payload.pusherGithubUserId }
    }
    // No author id and no username: nothing identifies the author.
    const anonymous = await queuedCommit({ author: { name: 'Bob' } })
    expect(anonymous.commit.authorGithubUserId).toBeUndefined()
    expect(anonymous.commit.authorGithubLogin).toBeUndefined()
    expect(anonymous.pusher).toBe('555')
    // GitHub normally sends the login, which is carried for link resolution.
    const byLogin = await queuedCommit({ author: { name: 'Alice', username: 'alice' } })
    expect(byLogin.commit.authorGithubLogin).toBe('alice')
    expect(byLogin.commit.authorGithubUserId).toBeUndefined()
    const byId = await queuedCommit({ author: { id: 7, username: 'alice' } })
    expect(byId.commit.authorGithubUserId).toBe('7')
    // A forged field in the delivery is not trusted over the author object.
    const forged = await queuedCommit({ authorGithubUserId: '999', author: { name: 'x' } })
    expect(forged.commit.authorGithubUserId).toBeUndefined()
  })

  it('stores only ids for PR comments and stores ids only for issue comments', async () => {
    expect(
      await send('issue_comment', {
        ...base,
        action: 'created',
        issue: { id: 1, number: 4, pull_request: {} },
        comment: { id: 77, body: 'secret comment' },
      })
    ).toBe(202)
    const prCall = mocks.enqueue.mock.calls[0]
    expect(prCall?.[5]).toBe('pull-request-comment')
    expect(JSON.stringify(prCall?.[4])).not.toContain('secret')
    expect(
      await send(
        'issue_comment',
        {
          ...base,
          action: 'created',
          issue: { id: 2, number: 5 },
          comment: { id: 78, body: 'secret' },
        },
        'd-2'
      )
    ).toBe(202)
    const issueCall = mocks.enqueue.mock.calls[1]
    expect(JSON.stringify(issueCall?.[4])).not.toContain('secret')
    expect(issueCall?.[4]).toEqual({
      action: 'created',
      commentId: '78',
      issueNumber: 5,
    })
    expect(issueCall?.[5]).toBe('issue-comment')
  })

  it('maps branch create and delete to the push path and ignores tags', async () => {
    expect(
      await send('create', { ...base, ref: 'proj-1', ref_type: 'branch' })
    ).toBe(202)
    expect(mocks.enqueue.mock.calls[0]?.[5]).toBe('push-updated')
    expect(
      await send('delete', { ...base, ref: 'v1', ref_type: 'tag' }, 'd-3')
    ).toBe(204)
  })
})

describe('receipt processing', () => {
  it('uninstall retains history and only disables connections', async () => {
    await process({
      eventKind: 'installation',
      githubRepositoryId: '0',
      payload: { action: 'deleted' },
    })
    expect(mocks.updateInstallation).toHaveBeenCalledWith(
      '7',
      expect.objectContaining({ state: 'removed' })
    )
    expect(mocks.disable).toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenCalledWith('r-1')
  })

  it('ignores installations that were never registered', async () => {
    mocks.getInstallation.mockResolvedValue(null)
    await process({ eventKind: 'installation', payload: { action: 'created' } })
    expect(mocks.updateInstallation).not.toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenCalled()
  })

  it('rename rewrites stored link URLs before updating the name', async () => {
    await process({
      eventKind: 'repository',
      payload: {
        action: 'renamed',
        fullName: 'org/renamed',
        defaultBranch: 'main',
        isPrivate: false,
        isArchived: false,
        defaultBranchChanged: false,
      },
    })
    expect(mocks.rewrite).toHaveBeenCalledWith(
      connection,
      'org/repo',
      'org/renamed'
    )
    expect(mocks.updateName).toHaveBeenCalledWith('t1', 'repo1', 'org/renamed')
    expect(mocks.rewrite.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.updateName.mock.invocationCallOrder[0] ?? 0
    )
  })

  it('applies archive, visibility and default branch changes', async () => {
    const run = (payload: Record<string, unknown>) =>
      process({
        eventKind: 'repository',
        payload: {
          fullName: 'org/repo',
          defaultBranch: 'trunk',
          isPrivate: null,
          isArchived: null,
          defaultBranchChanged: false,
          ...payload,
        },
      })
    await run({ action: 'archived' })
    await run({ action: 'privatized' })
    await run({ action: 'edited', defaultBranchChanged: true })
    await run({ action: 'deleted' })
    const updates = mocks.updateRepos.mock.calls.map((call) => call[2])
    expect(updates[0]).toEqual({ isArchived: true })
    expect(updates[1]).toEqual({ isPrivate: true })
    expect(updates[2]).toEqual({ defaultBranch: 'trunk' })
    expect(updates[3]).toMatchObject({ enabled: false })
  })

  it('repository removal from an installation keeps the connection row', async () => {
    await process({
      eventKind: 'installation-repositories',
      payload: { added: [], removed: [{ id: '88' }] },
    })
    expect(mocks.updateRepos).toHaveBeenCalledWith(
      '7',
      '88',
      expect.objectContaining({ enabled: false })
    )
  })

  it('applies a check through the repository with its pull request numbers', async () => {
    const check = {
      kind: 'check-run',
      externalId: '1',
      name: 'build',
      headSha: 'a'.repeat(40),
      state: 'FAILING',
      url: null,
      observedAt: 100,
      pullRequestNumbers: [9],
    }
    await process({ eventKind: 'check', payload: { check } })
    expect(mocks.applyCheck).toHaveBeenCalledWith('t1', 'repo1', [9], {
      kind: 'check-run',
      externalId: '1',
      name: 'build',
      url: null,
      headSha: 'a'.repeat(40),
      state: 'FAILING',
      observedAt: 100,
    })
  })

  it('records review verdicts for the stored pull request', async () => {
    mocks.findPullRequest.mockResolvedValue({ id: 'cpr_1' })
    await process({
      eventKind: 'pull-request-review',
      payload: {
        action: 'submitted',
        pullRequestNumber: 9,
        review: {
          id: '5',
          login: 'reviewer',
          githubUserId: '3',
          bot: false,
          state: 'CHANGES_REQUESTED',
          submittedAt: 100,
        },
      },
    })
    expect(mocks.applyReview).toHaveBeenCalledWith(
      't1',
      'cpr_1',
      expect.objectContaining({ state: 'CHANGES_REQUESTED', at: 100 })
    )
  })

  it('counts PR comments and leaves plain issue comments untouched', async () => {
    await process({
      eventKind: 'pull-request-comment',
      payload: {
        action: 'created',
        pullRequestNumber: 4,
        commentId: '77',
        at: 5,
      },
    })
    expect(mocks.applyComment).toHaveBeenCalledWith('t1', 'repo1', 4, {
      commentId: '77',
      action: 'created',
      at: 5,
    })
    mocks.applyComment.mockClear()
    await process({ eventKind: 'issue-comment', payload: null })
    expect(mocks.applyComment).not.toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenLastCalledWith('r-1')
  })

  it('completes receipts whose payload retention already cleared', async () => {
    await process({ eventKind: 'pull-request-updated', payload: null })
    expect(mocks.upsertPullRequest).not.toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenCalledWith('r-1')
  })
})
