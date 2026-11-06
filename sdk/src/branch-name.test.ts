import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BRANCH_FORMAT,
  formatBranchName,
  validateBranchFormat,
} from './branch-name'

describe('formatBranchName', () => {
  it('uses the default format with a lowercase identifier and bounded slug', () => {
    expect(
      formatBranchName({ identifier: 'PROJ-34', title: 'Make issue management fast' })
    ).toBe('proj-34-make-issue-management-fast')
    expect(
      formatBranchName({ identifier: 'PROJ-34', title: 'A'.repeat(41) + ' next' })
    ).toBe(`proj-34-${'a'.repeat(40)}`)
    expect(formatBranchName({ identifier: 'PROJ-34', title: 'Édition & review' })).toBe(
      'proj-34-edition-review'
    )
  })

  it('drops the separator when the title has no usable characters', () => {
    expect(formatBranchName({ identifier: 'PROJ-1', title: '!!!' })).toBe('proj-1')
  })

  it('applies a custom template and falls back from an invalid one', () => {
    expect(
      formatBranchName({ identifier: 'PROJ-1', title: 'Fix it', template: 'feature/{identifier}_{slug}' })
    ).toBe('feature/proj-1_fix-it')
    expect(
      formatBranchName({ identifier: 'PROJ-1', title: 'Fix it', template: '{slug}' })
    ).toBe('proj-1-fix-it')
  })
})

describe('validateBranchFormat', () => {
  it('accepts the default and rejects unsafe templates', () => {
    expect(validateBranchFormat(DEFAULT_BRANCH_FORMAT).valid).toBe(true)
    for (const bad of [
      '',
      '{slug}',
      '{identifier}-{identifier}',
      '{identifier}-{user}',
      '{identifier} {slug}',
      '../{identifier}',
      '{identifier}.lock',
      '/{identifier}',
      '{identifier}~1',
      'a'.repeat(101) + '{identifier}',
    ])
      expect(validateBranchFormat(bad).valid, bad).toBe(false)
  })
})
