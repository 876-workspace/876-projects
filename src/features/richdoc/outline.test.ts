import { createVisualPlanFixture } from '@876/projects/richdoc'
import { describe, expect, it } from 'vitest'

import { richDocOutline } from './outline.js'

describe('richDocOutline', () => {
  it('lists headings up to the requested level in order', () => {
    const doc = createVisualPlanFixture()
    const outline = richDocOutline(doc)
    expect(outline.map((item) => item.title)).toEqual([
      'Why now',
      'Design',
      'Delivery',
      'Risks and open questions',
      'Explanations and choices',
      'Acceptance and verification',
    ])
    expect(outline.every((item) => item.id.startsWith('rd-'))).toBe(true)
    expect(richDocOutline(doc, 1)).toHaveLength(0)
  })
})
