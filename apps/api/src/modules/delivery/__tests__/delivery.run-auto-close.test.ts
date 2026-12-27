import { describe, expect, it } from 'vitest'
import {
  decideRunClosure,
  type RunClosureFacts,
} from '../delivery.run-auto-close.js'

const now = 100_000
const facts: RunClosureFacts = {
  ownIssue: { id: 'iss_1', key: 'PROJ-1', done: true, canceled: false },
  openNamedIssues: [],
  runningSessionIds: ['worker'],
  lastActivityAt: now - 25 * 3600,
  openBriefIds: ['brief'],
  executionCount: 1,
}

describe('Run closure after silence', () => {
  it('accepts unfinished Briefs after a day with no activity', () => {
    expect(decideRunClosure(facts, now).action).toBe('completed')
    expect(
      decideRunClosure({ ...facts, runningSessionIds: [] }, now).action
    ).toBe('completed')
  })

  it('waits for recent sessions and open named Issues', () => {
    const active = { ...facts, lastActivityAt: now - 23 * 3600 }
    expect(decideRunClosure(active, now)).toMatchObject({
      reason: 'session-running',
    })
    expect(
      decideRunClosure({ ...active, runningSessionIds: [] }, now)
    ).toMatchObject({ reason: 'brief-open' })
    expect(
      decideRunClosure({ ...facts, openNamedIssues: ['PROJ-2'] }, now)
    ).toMatchObject({ reason: 'issue-open', ids: ['PROJ-2'] })
  })
})
