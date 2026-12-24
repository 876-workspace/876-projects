import { describe, expect, it } from 'vitest'
import { issueBranchName } from './branch-name'

describe('issueBranchName', () => {

  it('limits and trims the title portion', () => {
    expect(issueBranchName('PROJ-34', 'A'.repeat(41) + ' next')).toBe(
      `proj-34-${'a'.repeat(40)}`
    )
    expect(issueBranchName('PROJ-34', 'Édition & review')).toBe(
      'proj-34-edition-review'
    )
  })
})
