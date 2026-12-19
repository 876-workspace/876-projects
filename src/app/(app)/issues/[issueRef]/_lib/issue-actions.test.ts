import { describe, expect, it } from 'vitest'

import { issueRecordActions } from './issue-actions'

describe('issueRecordActions', () => {
  it('offers Edit as the primary action to editors', () => {
    expect(
      issueRecordActions({ identifier: 'PROJ-34', canEdit: true }).map(
        (action) => [
          action.label,
          action.placement,
          action.kind === 'link' ? action.href : null,
        ]
      )
    ).toEqual([['Edit', 'primary', '/issues/PROJ-34/edit']])
  })

  it('offers nothing to viewers who cannot edit', () => {
    expect(
      issueRecordActions({ identifier: 'PROJ-34', canEdit: false })
    ).toEqual([])
  })
})
