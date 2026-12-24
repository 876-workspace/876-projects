import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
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
