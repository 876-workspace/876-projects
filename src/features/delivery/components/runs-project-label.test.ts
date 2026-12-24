import { describe, expect, it } from 'vitest'
import { runsProjectLabel } from './runs-project-label'

describe('Runs project label', () => {

  it('does not fall back to an internal ID for an unavailable name', () => {
    expect(runsProjectLabel(undefined)).toBe('Unknown project')
    expect(runsProjectLabel('  ')).toBe('Unknown project')
  })
})
