import { describe, expect, it } from 'vitest'
import { enforcementOptions, scopeOptions } from './docs-policy-options'

describe('documentation settings options', () => {
  it('offers a project only values at or above the organization floor', () => {
    expect(
      enforcementOptions({
        enforcement: 'required',
        scope: 'contracts',
        allowDisabled: false,
      })
    ).toEqual(['required', 'strict'])
    expect(
      enforcementOptions({
        enforcement: 'advisory',
        scope: 'all',
        allowDisabled: true,
      })
    ).toEqual(['disabled', 'advisory', 'required', 'strict'])
    expect(
      scopeOptions({
        enforcement: 'advisory',
        scope: 'all',
        allowDisabled: false,
      })
    ).toEqual(['all'])
  })

  it('never offers disabled for the organization default', () => {
    expect(enforcementOptions(null)).toEqual(['advisory', 'required', 'strict'])
    expect(scopeOptions(null)).toEqual(['contracts', 'all'])
  })
})
