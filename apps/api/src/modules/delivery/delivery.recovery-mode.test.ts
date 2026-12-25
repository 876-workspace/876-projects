import { describe, expect, it } from 'vitest'
import { resolveRecoveryMode } from './delivery.recovery-service.js'

describe('resolveRecoveryMode', () => {
  it.each([undefined, '', '  '])('enforces when the mode is %j', (value) => {
    expect(resolveRecoveryMode(value)).toBe('enforce')
  })

  it('rejects an unknown mode', () => {
    expect(() => resolveRecoveryMode('sometimes')).toThrow()
  })
})
