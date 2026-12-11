import { describe, expect, it } from 'vitest'
import { runsProjectLabel } from './runs-project-label'

describe('Runs project label', () => {
  it('uses the readable name without trailing whitespace', () => {
    expect(runsProjectLabel('  Operations  ')).toBe('Operations')
  })

  it('does not fall back to an internal ID for an unavailable name', () => {
    expect(runsProjectLabel(undefined)).toBe('Unknown project')
    expect(runsProjectLabel('  ')).toBe('Unknown project')
  })
})
