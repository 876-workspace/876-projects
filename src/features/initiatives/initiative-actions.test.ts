import { describe, expect, it } from 'vitest'

import { initiativeRecordActions } from './initiative-actions'

describe('initiativeRecordActions', () => {

  it('offers nothing to viewers who cannot edit', () => {
    expect(initiativeRecordActions({ id: 'ini_1', canEdit: false })).toEqual([])
  })
})
