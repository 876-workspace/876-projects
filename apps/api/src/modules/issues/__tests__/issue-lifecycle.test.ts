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
