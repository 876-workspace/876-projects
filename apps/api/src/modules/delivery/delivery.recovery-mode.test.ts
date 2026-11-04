import { describe, expect, it } from 'vitest'
import { resolveRecoveryMode } from './delivery.recovery-service.js'

describe('resolveRecoveryMode', () => {
  it.each([undefined, '', '  '])('enforces when the mode is %j', (value) => {
    expect(resolveRecoveryMode(value)).toBe('enforce')
  })

  it.each(['off', 'dry-run', 'enforce'] as const)('honors %s', (value) => {
    expect(resolveRecoveryMode(value)).toBe(value)
  })

  it('rejects an unknown mode', () => {
    expect(() => resolveRecoveryMode('sometimes')).toThrow()
  })
})
