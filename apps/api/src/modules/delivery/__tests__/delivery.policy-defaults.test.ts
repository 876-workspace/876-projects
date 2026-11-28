import { describe, expect, it } from 'vitest'
import { DEVELOPMENT_POLICY_DEFAULTS } from '../delivery.policy-defaults.js'

describe('development policy defaults', () => {
  it('syncs native tasks by default so Claude to-do lists reach the live view', () => {
    expect(DEVELOPMENT_POLICY_DEFAULTS.nativeTaskSync).toBe(true)
  })
})
