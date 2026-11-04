import { createHmac } from 'node:crypto'
import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

// Characterization of the webhook ingress contract as of the move into the
// Code module: these assertions pin behaviour that the move must preserve.
const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  pending: vi.fn(),
  claim: vi.fn(),
  complete: vi.fn(),
  retry: vi.fn(),
  connections: vi.fn(),
}))
vi.mock('../code.repository.js', () => ({
  enqueueWebhook: mocks.enqueue,
  pendingWebhooks: mocks.pending,
  claimWebhook: mocks.claim,
  completeWebhook: mocks.complete,
  retryWebhook: mocks.retry,
  webhookConnections: mocks.connections,
  findWebhookLinks: vi.fn().mockResolvedValue([]),
  getConnection: vi.fn(),
  updateSnapshot: vi.fn(),
}))

import { createGitHubWebhookRouter } from '../code.routes.js'

const sign = (value: string, secret = 'webhook-secret') =>
  'sha256=' + createHmac('sha256', secret).update(value).digest('hex')

async function post(value: string, headers: Record<string, string>) {
  const app = express()
  app.use(express.raw({ type: 'application/json' }))
  app.use(createGitHubWebhookRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No address')
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/webhooks/github`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: value,
      }
    )
    return { status: response.status, text: await response.text() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const mergedBody = {
  action: 'closed',
  installation: { id: 7 },
  repository: { id: 88 },
  pull_request: {
    number: 12,
    merged: true,
    html_url: 'https://github.com/org/repo/pull/12',
    title: 'PROJ-1 ship',
    body: 'Closes PROJ-1. Private text.',
    merge_commit_sha: 'c'.repeat(40),
    head: { sha: 'a'.repeat(40), ref: 'proj-1' },
    base: { sha: 'b'.repeat(40), ref: 'main' },
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('PROJECTS_GITHUB_WEBHOOK_SECRET', 'webhook-secret')
})
afterEach(() => vi.unstubAllEnvs())

describe('GitHub webhook ingress characterization', () => {
  it('fails closed when the webhook secret is not configured', async () => {
    vi.stubEnv('PROJECTS_GITHUB_WEBHOOK_SECRET', '')
    const value = JSON.stringify(mergedBody)
    const response = await post(value, {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'd-1',
      'x-hub-signature-256': sign(value),
    })
    expect(response.status).toBe(503)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('rejects forged signatures for every accepted event kind', async () => {
    for (const event of ['issues', 'pull_request', 'push']) {
      const value = JSON.stringify(mergedBody)
      const response = await post(value, {
        'x-github-event': event,
        'x-github-delivery': 'forged-1',
        'x-hub-signature-256': sign(value, 'another-secret'),
      })
      expect(response.status).toBe(401)
    }
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('rejects a signature computed over different bytes', async () => {
    const value = JSON.stringify(mergedBody)
    const response = await post(value + ' ', {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'forged-2',
      'x-hub-signature-256': sign(value),
    })
    expect(response.status).toBe(401)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('rejects unsafe delivery ids and malformed signed JSON', async () => {
    const value = JSON.stringify(mergedBody)
    expect(
      (
        await post(value, {
          'x-github-event': 'pull_request',
          'x-github-delivery': 'bad id/..',
          'x-hub-signature-256': sign(value),
        })
      ).status
    ).toBe(400)
    const malformed = '{"installation":'
    expect(
      (
        await post(malformed, {
          'x-github-event': 'pull_request',
          'x-github-delivery': 'd-2',
          'x-hub-signature-256': sign(malformed),
        })
      ).status
    ).toBe(400)
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('replays reach the idempotent enqueue with the same delivery id', async () => {
    const value = JSON.stringify(mergedBody)
    const headers = {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'replay-1',
      'x-hub-signature-256': sign(value),
    }
    expect((await post(value, headers)).status).toBe(202)
    expect((await post(value, headers)).status).toBe(202)
    expect(mocks.enqueue.mock.calls.map((call) => call[0])).toEqual([
      'replay-1',
      'replay-1',
    ])
  })

  it('queues a merged PR without its raw body and keeps identifiers', async () => {
    const value = JSON.stringify(mergedBody)
    await post(value, {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'merge-1',
      'x-hub-signature-256': sign(value),
    })
    const [delivery, installation, repository, external, payload, kind] = mocks
      .enqueue.mock.calls[0] as unknown[]
    expect([delivery, installation, repository, external]).toEqual([
      'merge-1',
      '7',
      '88',
      '12',
    ])
    expect(kind).toBeUndefined()
    const queued = payload as { pull_request: Record<string, unknown> }
    expect(queued.pull_request).not.toHaveProperty('body')
    expect(queued.pull_request.references).toEqual(
      expect.arrayContaining([
        { identifier: 'PROJ-1', tier: 'closing', source: 'body-keyword' },
      ])
    )
    expect(JSON.stringify(payload)).not.toContain('Private text')
  })

  it('reduces push commit messages to a title and identifiers', async () => {
    const payload = {
      installation: { id: 7 },
      repository: { id: 88 },
      ref: 'refs/heads/proj-1',
      deleted: false,
      commits: [
        {
          id: 'd'.repeat(40),
          url: 'https://github.com/org/repo/commit/' + 'd'.repeat(40),
          message: 'Fixes PROJ-1 first line\n\nsecret body text',
        },
      ],
    }
    const value = JSON.stringify(payload)
    await post(value, {
      'x-github-event': 'push',
      'x-github-delivery': 'push-1',
      'x-hub-signature-256': sign(value),
    })
    const queued = mocks.enqueue.mock.calls[0]?.[4] as {
      commits: { title: string; references: unknown[] }[]
    }
    expect(queued.commits[0]).toMatchObject({
      title: 'Fixes PROJ-1 first line',
      references: [
        { identifier: 'PROJ-1', tier: 'closing', source: 'commit-keyword' },
      ],
    })
    expect(JSON.stringify(queued)).not.toContain('secret body text')
  })

  it('queues only issue identifiers for issues events', async () => {
    const value = JSON.stringify({
      installation: { id: 7 },
      repository: { id: 88 },
      issue: { id: 900, body: 'never stored' },
    })
    expect(
      (
        await post(value, {
          'x-github-event': 'issues',
          'x-github-delivery': 'iss-1',
          'x-hub-signature-256': sign(value),
        })
      ).status
    ).toBe(202)
    expect(mocks.enqueue).toHaveBeenCalledWith('iss-1', '7', '88', '900')
  })
})
