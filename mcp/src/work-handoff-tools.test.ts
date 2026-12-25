import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Config } from './config.js'
import { connectedGateway, textOf } from './gateway/test-support.js'

const FAKE_KEY = 'pjho_EXAMPLE-KEY-NOT-REAL'
const API_URL = 'https://projects-api.example.test'

const item = {
  position: 1,
  briefId: 'brf_1',
  briefKey: 'PRJ-B1',
  title: 'Search index',
  issueKey: 'PRJ-9',
  issueKeys: ['PRJ-9'],
  awaitingReview: false,
  status: 'working' as const,
  executionId: 'agex_1',
  message: 'Running the tests',
  messageAt: 1_900_000_000,
  startedAt: 1_900_000_000,
  finishedAt: null,
  pullRequestUrl: 'https://github.com/example/repository/pull/7',
}
const handoff = {
  object: 'projects.work-handoff' as const,
  id: 'who_1',
  projectId: 'prj_1',
  projectKey: 'PRJ',
  planId: 'plan_1',
  title: 'Faster search',
  harness: 'claude-duet' as const,
  harnessName: 'Claude Duet',
  model: 'model-1',
  status: 'open' as const,
  closeReason: null,
  key: { lastFour: 'xxxx', expiresAt: 2_000_000_000, state: 'active' as const },
  createdByUserId: null,
  createdByExecutionId: null,
  lastContactAt: 1_900_000_000,
  createdAt: 1_890_000_000,
  closedAt: null,
  items: [item],
}
const ok = <T>(data: T) => ({ data, error: null }) as never

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

async function serve(overrides: Partial<Config> = {}) {
  const g = await connectedGateway({ apiUrl: API_URL, ...overrides })
  close = g.close
  const handoffs = g.operator.delivery.workHandoffs
  const issued = { handoff, key: FAKE_KEY }
  const spies = {
    create: vi.spyOn(handoffs, 'create').mockResolvedValue(ok(issued)),
    replaceKey: vi.spyOn(handoffs, 'replaceKey').mockResolvedValue(ok(issued)),
    revokeKey: vi.spyOn(handoffs, 'revokeKey').mockResolvedValue(ok(handoff)),
    close: vi
      .spyOn(handoffs, 'close')
      .mockResolvedValue(ok({ ...handoff, status: 'closed' })),
    retrieve: vi.spyOn(handoffs, 'retrieve').mockResolvedValue(ok(handoff)),
    list: vi
      .spyOn(handoffs, 'list')
      .mockResolvedValue(
        ok({ object: 'list', data: [handoff], has_more: false })
      ),
    plan: vi
      .spyOn(g.operator.plans, 'retrieve')
      .mockResolvedValue(ok({ id: 'plan_1', sourceFolder: 'faster-search' })),
  }
  const call = async (name: string, args: Record<string, unknown>) =>
    (await g.client.callTool({ name, arguments: args })) as CallToolResult
  return {
    spies,
    handoffs,
    read: (action: string, rest: Record<string, unknown> = {}) =>
      call('projects_read', { resource: 'work_handoff', action, ...rest }),
    write: (action: string, change: Record<string, unknown>) =>
      call('projects_write', {
        resource: 'work_handoff',
        action,
        items: [change],
      }),
  }
}

const timesKeyAppears = (value: unknown) =>
  JSON.stringify(value).split(FAKE_KEY).length - 1

const CREATE = {
  input: {
    briefIds: ['brf_1'],
    harness: 'claude-duet',
    model: 'model-1',
    repository: 'example/repository',
    integrationBranch: 'feature/faster-search',
  },
}

const worker: Partial<Config> = {
  principal: {
    role: 'worker',
    grant: { executionId: 'agex_own', runId: 'run_own', issueIds: ['iss_1'] },
    capabilities: null,
    expiresAt: 4_000_000_000,
  },
}

describe('work_handoff', () => {
  it('creates a handoff and returns the prompt as text and the handoff as data', async () => {
    const g = await serve()
    const result = await g.write('create', CREATE)
    expect(result.isError, textOf(result)).toBeFalsy()
    expect(g.spies.create).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        briefIds: ['brf_1'],
        harness: 'claude-duet',
        model: 'model-1',
        withKey: true,
        expiresInDays: 7,
      })
    )
    expect(g.spies.create.mock.calls[0]![1]).not.toHaveProperty('repository')
    const text = textOf(result)
    expect(text).toContain('Repository: example/repository')
    expect(text).toContain('Integration branch: feature/faster-search')
    expect(text).toContain('Plan folder: plans/faster-search')
    expect(text).toContain(`export H=${API_URL}/handoff`)
    expect(text).toContain('Never stop because reporting failed.')
    expect(JSON.stringify(result.structuredContent)).toContain('who_1')
    // Once in the prompt, and nowhere else in the whole answer.
    expect(timesKeyAppears(result)).toBe(1)
    expect(timesKeyAppears(result.structuredContent)).toBe(0)
  })

  it('names an outside pull request', async () => {
    const g = await serve()
    const identify = vi.spyOn(g.handoffs, 'identifyOutside').mockResolvedValue(
      ok({
        number: 7,
        title: 'Search index',
        agentName: 'Grok Bot',
        model: null,
        issueKeys: ['PRJ-9'],
      })
    )
    await g.write('identify', {
      input: {
        pullRequestUrl: 'https://github.com/Example/Repository/pull/7',
        agent: 'grok-bot',
        issue: 'PRJ-9',
      },
    })
    expect(identify).toHaveBeenCalledWith('org_test_123', {
      pullRequestUrl: 'https://github.com/example/repository/pull/7',
      agent: 'grok-bot',
      issue: 'PRJ-9',
    })
  })

  it('refuses a key for a server that only this machine can reach', async () => {
    const g = await serve({ apiUrl: 'http://127.0.0.1:4000' })
    for (const result of [
      await g.write('create', CREATE),
      await g.write('update', {
        ref: 'who_1',
        input: { action: 'replace_key' },
      }),
    ]) {
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(
        'A cloud agent cannot reach this Projects server.'
      )
    }
    expect(g.spies.create).not.toHaveBeenCalled()
    expect(g.spies.replaceKey).not.toHaveBeenCalled()
  })

  it('replaces the key and returns the prompt again', async () => {
    const g = await serve()
    const result = await g.write('update', {
      ref: 'who_1',
      input: { action: 'replace_key', expiresInDays: 2 },
    })
    expect(result.isError, textOf(result)).toBeFalsy()
    expect(g.spies.replaceKey).toHaveBeenCalledWith('org_test_123', 'who_1', {
      expiresInDays: 2,
    })
    expect(timesKeyAppears(result)).toBe(1)
    expect(timesKeyAppears(result.structuredContent)).toBe(0)
  })

  it.each([
    ['revoke_key', 'revokeKey'],
    ['close', 'close'],
  ] as const)('runs %s without returning a prompt', async (action, method) => {
    const g = await serve()
    const result = await g.write('update', { ref: 'who_1', input: { action } })
    expect(result.isError, textOf(result)).toBeFalsy()
    expect(g.spies[method]).toHaveBeenCalledWith('org_test_123', 'who_1')
    expect(textOf(result)).toContain('Faster search')
    expect(timesKeyAppears(result)).toBe(0)
  })

  it('refuses prompt fields on an action that returns no prompt', async () => {
    const g = await serve()
    const result = await g.write('update', {
      ref: 'who_1',
      input: { action: 'close', expiresInDays: 2 },
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('replace_key only')
    expect(g.spies.close).not.toHaveBeenCalled()
  })

  it('reads and lists handoffs without a key', async () => {
    const g = await serve()
    const one = await g.read('get', {
      refs: ['who_1'],
      view: 'detail',
    })
    expect(one.isError, textOf(one)).toBeFalsy()
    expect(textOf(one)).toContain('PRJ-B1')
    expect(textOf(one)).toContain('Running the tests')
    expect(textOf(one)).toContain('/pull/7')
    const brief = await g.read('get', { refs: ['who_1'] })
    const many = await g.read('list')
    expect(many.isError, textOf(many)).toBeFalsy()
    expect(g.spies.list).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ state: 'open' })
    )
    for (const result of [one, brief, many]) {
      expect(timesKeyAppears(result)).toBe(0)
      expect(JSON.stringify(result)).not.toContain('pjho_')
    }
  })

  it('refuses every write to a worker without calling the API', async () => {
    const g = await serve(worker)
    for (const result of [
      await g.write('create', CREATE),
      await g.write('update', { ref: 'who_1', input: { action: 'close' } }),
      await g.write('update', {
        ref: 'who_1',
        input: { action: 'replace_key' },
      }),
      await g.write('update', {
        ref: 'who_1',
        input: { action: 'revoke_key' },
      }),
    ]) {
      expect(result.isError, textOf(result)).toBe(true)
      expect(textOf(result)).toMatch(/may not|not authorized|forbidden/i)
    }
    for (const name of ['create', 'replaceKey', 'revokeKey', 'close'] as const)
      expect(g.spies[name]).not.toHaveBeenCalled()
  })
})
