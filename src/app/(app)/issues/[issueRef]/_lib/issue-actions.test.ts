import { describe, expect, it } from 'vitest'

import { issueRecordActions } from './issue-actions'

describe('issueRecordActions', () => {

  it('offers nothing to viewers who cannot edit', () => {
    expect(
      issueRecordActions({ identifier: 'PROJ-34', canEdit: false })
    ).toEqual([])
  })
})
