import { describe, expect, it } from 'vitest'

import { visibleProjectIds } from '../initiative-visibility.js'

describe('Project read restriction', () => {
  it('documents that no per-Project read restriction exists today', async () => {
    // Team access content enforcement is still pending (see
    // docs/architecture/projects-team-access.md), so every Project in the
    // tenant is readable and the visibility seam passes ids through. When a
    // restriction lands, this test must change with it.
    expect(await visibleProjectIds('ten_1', ['prj_a', 'prj_b'])).toEqual([
      'prj_a',
      'prj_b',
    ])
  })
})
