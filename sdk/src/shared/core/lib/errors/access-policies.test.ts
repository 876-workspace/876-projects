import { describe, expect, it } from 'vitest'

import { getError } from './helpers.js'

describe('access-policy error registry', () => {

  it('carries the param through to the resolved error', () => {
    const error = getError('access-policy/invalid-rule', { param: 'rule' })
    expect(error.code).toBe('access-policy/invalid-rule')
    expect(error.param).toBe('rule')
  })
})
