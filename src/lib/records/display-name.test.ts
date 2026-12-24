import { describe, expect, it } from 'vitest'
import { recordDisplayName } from './display-name'

describe('recordDisplayName', () => {
  it.each([undefined, null, ' ', ' prj_123 '])(
    'uses the fallback for %s',
    (label) => {
      expect(recordDisplayName(label, 'Project unavailable', 'prj_123')).toBe(
        'Project unavailable'
      )
    }
  )
})
