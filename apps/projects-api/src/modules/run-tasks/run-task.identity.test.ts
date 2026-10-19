import { describe, expect, it } from 'vitest'
import { canonicalTaskAttempts } from './run-task.identity.js'

describe('stable native Task identity', () => {
  const identity = {
    harnessKey: 'codex',
    externalListId: 'assignment-list',
    externalTaskId: 'register',
  }
  it('canonicalizes resumed representations using the latest semantic status', () => {
    expect(
      canonicalTaskAttempts([
        {
          taskId: 'old',
          status: 'pending',
          updatedAt: 1,
          syncLinks: [identity],
        },
        {
          taskId: 'new',
          status: 'completed',
          updatedAt: 2,
          syncLinks: [identity],
        },
      ])
    ).toEqual([{ id: 'old', status: 'completed', aliases: ['new', 'old'] }])
  })
  it('does not merge session-local IDs without a durable list identity', () => {
    expect(
      canonicalTaskAttempts([
        {
          taskId: 'old',
          status: 'pending',
          updatedAt: 1,
          syncLinks: [{ ...identity, externalListId: '' }],
        },
        {
          taskId: 'new',
          status: 'completed',
          updatedAt: 2,
          syncLinks: [{ ...identity, externalListId: '' }],
        },
      ])
    ).toHaveLength(2)
  })
})
