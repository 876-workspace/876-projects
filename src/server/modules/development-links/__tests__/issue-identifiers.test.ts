import { describe, expect, it } from 'vitest'
import { extractIssueIdentifiers } from '../issue-identifiers.js'

describe('extractIssueIdentifiers', () => {
  it('finds identifiers in branch, PR and commit text once', () => {
    expect(extractIssueIdentifiers('feat/proj-34-fast', 'PROJ-34: work', 'Fixes proj-35')).toEqual(['PROJ-34', 'PROJ-35'])
  })

  it('ignores malformed names and caps untrusted text', () => {
    expect(extractIssueIdentifiers('PROJ-0 PROJ-2x foo-1')).toEqual(['FOO-1'])
    expect(extractIssueIdentifiers(Array.from({ length: 30 }, (_, i) => `PROJ-${i + 1}`).join(' '))).toHaveLength(20)
  })
})
