import { describe, expect, it } from 'vitest'

import { projectRecordActions } from './project-actions'

describe('projectRecordActions', () => {

  it('offers nothing to viewers who cannot edit', () => {
    expect(projectRecordActions({ id: 'prj_1', canEdit: false })).toEqual([])
  })
})
