import { describe, expect, it } from 'vitest'
import { recordDisplayName } from './display-name'

describe('recordDisplayName', () => {
  it('trims readable labels and preserves legitimate display keys', () => {
    expect(recordDisplayName('  Fix the launch checklist  ', 'Unavailable', 'iss_12')).toBe('Fix the launch checklist')
    expect(recordDisplayName('PROJ-12', 'Unavailable', 'iss_12')).toBe('PROJ-12')
  })

  it.each([undefined, null, ' ', ' prj_123 '])('uses the fallback for %s', (label) => {
    expect(recordDisplayName(label, 'Project unavailable', 'prj_123')).toBe('Project unavailable')
  })
})
