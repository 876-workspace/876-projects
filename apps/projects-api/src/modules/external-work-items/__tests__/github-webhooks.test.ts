import { createHmac } from 'node:crypto'
import express from 'express'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  pending: vi.fn(),
  claim: vi.fn(),
  links: vi.fn(),
  connection: vi.fn(),
  snapshot: vi.fn(),
  complete: vi.fn(),
  retry: vi.fn(),
  provider: vi.fn(),
  get: vi.fn(),
  connections: vi.fn(),
  merge: vi.fn(),
}))
vi.mock('../external-work-items.repository.js', () => ({
  enqueueWebhook: mocks.enqueue,
  pendingWebhooks: mocks.pending,
  claimWebhook: mocks.claim,
  findWebhookLinks: mocks.links,
  getConnection: mocks.connection,
  updateSnapshot: mocks.snapshot,
  completeWebhook: mocks.complete,
  retryWebhook: mocks.retry,
  webhookConnections: mocks.connections,
}))
vi.mock('../../development-links/index.js', async (original) => ({
  ...(await original<typeof import('../../development-links/index.js')>()),
  reconcileSignedMerge: mocks.merge,
}))
vi.mock('../../../providers/github-issues.js', async (original) => ({
  ...(await original<typeof import('../../../providers/github-issues.js')>()),
  createGitHubIssueProvider: mocks.provider,
}))
import {
  createGitHubWebhookRouter,
  verifyGitHubWebhook,
} from '../github-webhooks.js'
import { GitHubProviderError } from '../../../providers/github-issues.js'
const body = JSON.stringify({
  installation: { id: 7 },
  repository: { id: 88 },
  issue: { id: 900, state: 'open' },
})
const signature = (value: string) =>
  'sha256=' + createHmac('sha256', 'webhook-secret').update(value).digest('hex')
async function call(
  path: string,
  method: string,
  value?: string,
  headers?: Record<string, string>
) {
  const app = express()
  app.use(express.raw({ type: 'application/json' }))
  app.use(createGitHubWebhookRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: value,
    })
    return { status: response.status, text: await response.text() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('PROJECTS_GITHUB_WEBHOOK_SECRET', 'webhook-secret')
  vi.stubEnv('CRON_SECRET', 'cron-secret')
  mocks.pending.mockResolvedValue([
    {
      deliveryId: 'delivery-1',
      installationId: '7',
      githubRepositoryId: '88',
      externalId: '900',
      attempts: 0,
    },
  ])
  mocks.claim.mockResolvedValue(true)
  mocks.links.mockResolvedValue([
    {
      id: 'extwi_1',
      tenantId: 'tenant1',
      repositoryId: 'repo1',
      workItemId: 'iss1',
      externalNumber: 42,
    },
  ])
  mocks.connection.mockResolvedValue({
    installationId: '7',
    githubRepositoryId: '88',
  })
  mocks.provider.mockResolvedValue({ getIssue: mocks.get })
  mocks.get.mockResolvedValue({ externalId: '900', state: 'closed' })
})
afterEach(() => vi.unstubAllEnvs())
describe('GitHub signed inbound issue events', () => {
  it('queues only validated signed terminal merge metadata', async () => {
    const merge = {
      action: 'closed',
      installation: { id: 7 },
      repository: { id: 88 },
      pull_request: {
        number: 832,
        merged: true,
        html_url: 'https://github.com/876-workspace/876/pull/832',
        merge_commit_sha: 'b'.repeat(40),
        head: { sha: 'a'.repeat(40) },
        body: 'Private PR description must not be retained',
      },
    }
    const raw = JSON.stringify(merge)
    const response = await call('/webhooks/github', 'POST', raw, {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'merge-832',
      'x-hub-signature-256': signature(raw),
    })
    expect(response.status).toBe(202)
    const retained = mocks.enqueue.mock.calls.at(-1)![4]
    expect(retained.pull_request).not.toHaveProperty('body')
    expect(mocks.enqueue).toHaveBeenCalledWith(
      'merge-832',
      '7',
      '88',
      '832',
      retained
    )
    const unmerged = JSON.stringify({
      ...merge,
      pull_request: { ...merge.pull_request, merged: false },
    })
    mocks.enqueue.mockClear()
    expect(
      (
        await call('/webhooks/github', 'POST', unmerged, {
          'x-github-event': 'pull_request',
          'x-github-delivery': 'closed-832',
          'x-hub-signature-256': signature(unmerged),
        })
      ).status
    ).toBe(204)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('reconciles merge link evidence only within connected repositories', async () => {
    const payload = {
      action: 'closed',
      installation: { id: 7 },
      repository: { id: 88 },
      pull_request: {
        number: 832,
        merged: true,
        html_url: 'https://github.com/876-workspace/876/pull/832',
        merge_commit_sha: 'b'.repeat(40),
        head: { sha: 'a'.repeat(40) },
      },
    }
    mocks.pending.mockResolvedValue([
      {
        deliveryId: 'merge-832',
        installationId: '7',
        githubRepositoryId: '88',
        eventKind: 'pull-request-merged',
        payload,
        attempts: 0,
      },
    ])
    mocks.connections.mockResolvedValue([
      {
        tenantId: 'tenant1',
        repositoryId: 'repo1',
        fullName: '876-workspace/876',
      },
    ])
    expect(
      (
        await call('/internal/github/webhooks/process', 'GET', undefined, {
          authorization: 'Bearer cron-secret',
        })
      ).status
    ).toBe(200)
    expect(mocks.merge).toHaveBeenCalledWith(
      'tenant1',
      'repo1',
      '876-workspace/876',
      payload
    )
    expect(mocks.snapshot).not.toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenCalledWith('merge-832')
  })
  it('checks exact bytes and rejects invalid or malformed signatures', () => {
    expect(
      verifyGitHubWebhook(Buffer.from(body), signature(body), 'webhook-secret')
    ).toBe(true)
    expect(
      verifyGitHubWebhook(
        Buffer.from(body + ' '),
        signature(body),
        'webhook-secret'
      )
    ).toBe(false)
    expect(
      verifyGitHubWebhook(Buffer.from(body), 'short', 'webhook-secret')
    ).toBe(false)
  })
  it('queues verified identifiers and acknowledges without provider calls', async () => {
    expect(
      (
        await call('/webhooks/github', 'POST', body, {
          'x-hub-signature-256': signature(body),
          'x-github-event': 'issues',
          'x-github-delivery': 'delivery-1',
        })
      ).status
    ).toBe(202)
    expect(mocks.enqueue).toHaveBeenCalledWith('delivery-1', '7', '88', '900')
    expect(mocks.provider).not.toHaveBeenCalled()
  })
  it('rejects an invalid signature without persisting untrusted payloads', async () => {
    expect(
      (
        await call('/webhooks/github', 'POST', body, {
          'x-hub-signature-256': signature('bad'),
          'x-github-event': 'issues',
        })
      ).status
    ).toBe(401)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('ignores irrelevant signed events', async () => {
    expect(
      (
        await call('/webhooks/github', 'POST', body, {
          'x-hub-signature-256': signature(body),
          'x-github-event': 'issue_comment',
        })
      ).status
    ).toBe(204)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('requires authorization for the background worker', async () => {
    expect(
      (await call('/internal/github/webhooks/process', 'GET')).status
    ).toBe(401)
    expect(mocks.pending).not.toHaveBeenCalled()
  })
  it('refreshes current remote truth rather than trusting out-of-order event state', async () => {
    expect(
      (
        await call('/internal/github/webhooks/process', 'GET', undefined, {
          authorization: 'Bearer cron-secret',
        })
      ).status
    ).toBe(200)
    expect(mocks.snapshot).toHaveBeenCalledWith('tenant1', 'iss1', 'extwi_1', {
      externalId: '900',
      state: 'closed',
    })
    expect(mocks.complete).toHaveBeenCalledWith('delivery-1')
  })
  it('does no work when another processor holds the durable receipt lease', async () => {
    mocks.claim.mockResolvedValue(false)
    await call('/internal/github/webhooks/process', 'GET', undefined, {
      authorization: 'Bearer cron-secret',
    })
    expect(mocks.provider).not.toHaveBeenCalled()
    expect(mocks.complete).not.toHaveBeenCalled()
  })
  it('ignores issues unlinked from Projects without creating internal work', async () => {
    mocks.links.mockResolvedValue([])
    await call('/internal/github/webhooks/process', 'GET', undefined, {
      authorization: 'Bearer cron-secret',
    })
    expect(mocks.provider).not.toHaveBeenCalled()
    expect(mocks.complete).toHaveBeenCalled()
  })
  it('retains failures for delayed retry', async () => {
    mocks.get.mockRejectedValue(
      new GitHubProviderError('projects/github-rate-limited')
    )
    await call('/internal/github/webhooks/process', 'GET', undefined, {
      authorization: 'Bearer cron-secret',
    })
    expect(mocks.retry).toHaveBeenCalledWith('delivery-1', 1)
    expect(mocks.complete).not.toHaveBeenCalled()
  })
})
