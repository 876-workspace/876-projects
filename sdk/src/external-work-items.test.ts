import { describe, expect, it } from 'vitest'
import { formatGitHubPrReferences } from './external-work-items.js'
const items = [
  {
    provider: 'github',
    repository: 'org/repo',
    number: 42,
    type: 'Feature',
    state: 'closed',
    url: 'https://github.com/org/repo/issues/42',
  },
]
describe('external tracking and intentional PR references', () => {
  it.each([
    [true, 'main', 'Fixes #42'],
    [false, 'main', 'Refs #42'],
    [true, 'integration', 'Refs #42'],
  ])(
    'uses complete=%s base=%s appropriately',
    (complete, baseBranch, expected) => {
      expect(
        formatGitHubPrReferences(items, {
          complete,
          baseBranch,
          defaultBranch: 'main',
          targetRepository: 'org/repo',
        })
      ).toBe(expected)
    }
  )
  it('uses cross repository references and de-duplicates intentional links', () => {
    expect(
      formatGitHubPrReferences([...items, ...items], {
        complete: true,
        baseBranch: 'main',
        defaultBranch: 'main',
        targetRepository: 'org/other',
      })
    ).toBe('Fixes org/repo#42')
  })
})
