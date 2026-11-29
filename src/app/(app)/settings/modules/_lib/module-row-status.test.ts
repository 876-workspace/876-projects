import { describe, expect, it } from 'vitest'

import { resolveModuleRowStatus } from './module-row-status.js'

describe('resolveModuleRowStatus', () => {
  it('shows unentitled modules as not-in-plan without an action', () => {
    expect(
      resolveModuleRowStatus({
        optional: true,
        entitled: false,
        organizationEnabled: true,
      })
    ).toEqual({ status: 'not-in-plan' })
  })

  it('shows entitled modules with no override as enabled', () => {
    expect(
      resolveModuleRowStatus({
        optional: true,
        entitled: true,
        organizationEnabled: true,
      })
    ).toEqual({ status: 'enabled', action: 'disable' })
  })

  it('shows entitled-but-disabled modules with an enable action', () => {
    expect(
      resolveModuleRowStatus({
        optional: true,
        entitled: true,
        organizationEnabled: false,
      })
    ).toEqual({ status: 'disabled', action: 'enable' })
  })

  it('shows required modules without a disable action', () => {
    expect(
      resolveModuleRowStatus({
        optional: false,
        entitled: true,
        organizationEnabled: true,
      })
    ).toEqual({ status: 'enabled', action: null })
  })

  it('never offers an action that could imply manufactured entitlement', () => {
    const row = resolveModuleRowStatus({
      optional: true,
      entitled: false,
      organizationEnabled: false,
    })
    expect(row.status).toBe('not-in-plan')
    expect('action' in row ? row.action : undefined).toBeUndefined()
  })
})
