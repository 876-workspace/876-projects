import { describe, expect, it } from 'vitest'
import { issueBranchName } from './branch-name'

describe('issueBranchName', () => {
  it('uses the lowercase identifier and a readable slug', () => {
    expect(issueBranchName('PROJ-34', 'Make issue management fast')).toBe(
      'proj-34-make-issue-management-fast'
    )
  })

  it('limits and trims the title portion', () => {
    expect(issueBranchName('PROJ-34', 'A'.repeat(41) + ' next')).toBe(
      `proj-34-${'a'.repeat(40)}`
    )
    expect(issueBranchName('PROJ-34', 'Édition & review')).toBe(
      'proj-34-edition-review'
    )
  })
})
