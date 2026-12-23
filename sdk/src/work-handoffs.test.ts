import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from './test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from './client.js'
import {
  createWorkHandoffSchema,
  workHandoffSchema,
  type WorkHandoff,
} from './work-handoffs.js'

const handoff: WorkHandoff = {
  object: 'projects.work-handoff',
  id: 'who_1',
  projectId: 'prj_1',
  projectKey: 'PRJ',
  planId: null,
  title: 'Cloud work',
  harness: 'claude-duet',
  harnessName: 'Claude Duet',
  model: 'example-model',
  status: 'open',
  closeReason: null,
  key: { lastFour: 'abcd', expiresAt: 2, state: 'active' },
  createdByUserId: null,
  createdByExecutionId: null,
  lastContactAt: null,
  createdAt: 1,
  closedAt: null,
  items: [],
}
const input = {
  briefIds: ['impbrf_1'],
  harness: 'claude-duet' as const,
  model: 'example-model',
}

describe('work handoff contracts', () => {
  it('fills in a key for 7 days', () => {
    expect(createWorkHandoffSchema.parse(input)).toEqual({
      ...input,
      withKey: true,
      expiresInDays: 7,
    })
  })

  it.each([
    [{ briefIds: [] }],
    [{ briefIds: ['a', 'a'] }],
    [{ briefIds: Array.from({ length: 31 }, (_, index) => `b${index}`) }],
    [{ expiresInDays: 0 }],
    [{ expiresInDays: 31 }],
    [{ expiresInDays: 1.5 }],
    [{ harness: 'codex' }],
    [{ model: ' ' }],
    [{ key: 'pjho_fake' }],
  ])('refuses %j', (change) => {
    expect(
      createWorkHandoffSchema.safeParse({ ...input, ...change }).success
    ).toBe(false)
  })

  it('refuses a handoff that carries a key hash', () => {
    expect(
      workHandoffSchema.safeParse({ ...handoff, keyHash: 'x' }).success
    ).toBe(false)
  })
})

describe('work handoff resource', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const { workHandoffs } = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  }).delivery
  const base =
    'http://projects.test/v1/organizations/org/delivery/work-handoffs'
  const issued = { handoff, key: 'pjho_fake' }

  beforeEach(() => fetch.mockReset())

  it.each([
    [
      'create',
      () => workHandoffs.create('org', input),
      ['POST', base, input],
      issued,
    ],
    [
      'retrieve',
      () => workHandoffs.retrieve('org', 'who/1'),
      ['GET', `${base}/who%2F1`, undefined],
      handoff,
    ],
    [
      'replaceKey',
      () => workHandoffs.replaceKey('org', 'who_1', { expiresInDays: 2 }),
      ['POST', `${base}/who_1/key`, { expiresInDays: 2 }],
      issued,
    ],
    [
      'revokeKey',
      () => workHandoffs.revokeKey('org', 'who_1'),
      ['POST', `${base}/who_1/key/revoke`, {}],
      handoff,
    ],
    [
      'close',
      () => workHandoffs.close('org', 'who_1'),
      ['POST', `${base}/who_1/close`, {}],
      handoff,
    ],
    [
      'list',
      () =>
        workHandoffs.list('org', {
          state: 'all',
          projectId: 'prj_1',
          limit: 5,
        }),
      ['GET', `${base}?state=all&projectId=prj_1&limit=5`, undefined],
      {
        object: 'list',
        data: [handoff],
        has_more: false,
        total_count: null,
        url: '/work-handoffs',
      },
    ],
  ])('%s calls its route', async (_name, call, expected, data) => {
    fetch.mockResolvedValueOnce(Response.json({ data, error: null }))
    const result = await call()
    const [url, init] = fetch.mock.calls[0]!

    expect(result).toEqual({ data, error: null })
    expect([
      init?.method,
      String(url),
      init?.body ? JSON.parse(String(init.body)) : undefined,
    ]).toEqual(expected)
  })
})
