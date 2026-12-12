import { expect, it } from 'vitest'
import { recentWorkDescription } from './recent-work-description.js'

it('shows only the issue summary for issue-backed work', () => {
  expect(
    recentWorkDescription({
      issueIdentifier: 'X-1',
      issueSummary: 'Issue summary',
      changedPaths: ['a.ts'],
    })
  ).toBe('Issue summary')
  expect(
    recentWorkDescription({
      issueIdentifier: 'X-1',
      issueSummary: null,
      changedPaths: ['a.ts'],
    })
  ).toBeNull()
})

it('shows individual changed files rather than a storage bucket summary', () => {
  expect(
    recentWorkDescription({
      issueIdentifier: null,
      issueSummary: 'Bucket',
      changedPaths: ['a.ts', 'b.ts', 'c.ts'],
    })
  ).toBe('a.ts · b.ts')
  expect(
    recentWorkDescription({
      issueIdentifier: null,
      issueSummary: 'Bucket',
      changedPaths: [],
    })
  ).toBeNull()
})
