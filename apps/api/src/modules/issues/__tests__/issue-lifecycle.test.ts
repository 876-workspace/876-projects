import { describe, expect, it } from 'vitest'
import { issueLifecycle, type IssueStatusCategory } from '../issue-lifecycle.js'
const categories: IssueStatusCategory[] = [
  'triage',
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
]
describe('Issue lifecycle category transitions', () => {
  for (const from of categories)
    for (const to of categories) {
      it(`${from} → ${to} determines exactly the current terminal timestamp`, () => {
        const prior = issueLifecycle(from, 1n)
        const next = { ...prior, ...issueLifecycle(to, 2n) }
        expect(next.completedAt).toBe(to === 'completed' ? 2n : null)
        expect(next.canceledAt).toBe(to === 'canceled' ? 2n : null)
      })
    }
})

describe('Issue lifecycle updates of an existing Issue', () => {
  for (const category of ['completed', 'canceled'] as const) {
    const current = {
      category,
      completedAt: category === 'completed' ? 1n : null,
      canceledAt: category === 'canceled' ? 1n : null,
    }
    it(`keeps the time within ${category}`, () => {
      expect(issueLifecycle(category, 2n, current)).toEqual({
        completedAt: current.completedAt,
        canceledAt: current.canceledAt,
      })
    })
  }

  it('uses the current time when a completed Issue has none', () => {
    expect(
      issueLifecycle('completed', 2n, {
        category: 'completed',
        completedAt: null,
        canceledAt: null,
      }).completedAt
    ).toBe(2n)
  })

  it('ignores a time left behind by a state that is not completed', () => {
    expect(
      issueLifecycle('completed', 2n, {
        category: 'started',
        completedAt: 1n,
        canceledAt: null,
      }).completedAt
    ).toBe(2n)
  })
})
