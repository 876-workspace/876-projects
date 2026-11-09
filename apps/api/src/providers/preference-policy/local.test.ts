import { describe, expect, it } from 'vitest'
import { preferencePolicyLocal } from './local.js'

describe('preferencePolicyLocal', () => {
  it('returns standard profile and empty locks', async () => {
    const profile = await preferencePolicyLocal.profileFor('org_1')
    expect(profile).toBe('standard')

    const locks = await preferencePolicyLocal.locks('org_1')
    expect(locks).toEqual([])
  })
})
