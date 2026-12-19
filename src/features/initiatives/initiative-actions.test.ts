import { describe, expect, it } from 'vitest'

import { initiativeRecordActions } from './initiative-actions'

describe('initiativeRecordActions', () => {
  it('offers Edit as the primary action to editors', () => {
    expect(
      initiativeRecordActions({ id: 'ini_1', canEdit: true }).map((action) => [
        action.label,
        action.placement,
        action.kind === 'link' ? action.href : null,
      ])
    ).toEqual([['Edit', 'primary', '/initiatives/ini_1/edit']])
  })

  it('offers nothing to viewers who cannot edit', () => {
    expect(initiativeRecordActions({ id: 'ini_1', canEdit: false })).toEqual([])
  })
})
