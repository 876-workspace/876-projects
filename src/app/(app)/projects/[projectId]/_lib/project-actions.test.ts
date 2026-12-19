import { describe, expect, it } from 'vitest'

import { projectRecordActions } from './project-actions'

describe('projectRecordActions', () => {
  it('puts Appearance, Save as template and Clone in the overflow for editors', () => {
    expect(
      projectRecordActions({ id: 'prj 1', canEdit: true }).map((action) => [
        action.label,
        action.placement,
        action.kind === 'link' ? action.href : action.kind,
      ])
    ).toEqual([
      ['Appearance…', 'overflow', 'command'],
      ['Save as template', 'overflow', '/projects/prj%201/save-as-template'],
      ['Clone', 'overflow', '/projects/prj%201/clone'],
    ])
  })

  it('offers nothing to viewers who cannot edit', () => {
    expect(projectRecordActions({ id: 'prj_1', canEdit: false })).toEqual([])
  })
})
