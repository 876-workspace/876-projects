import { describe, expect, it } from 'vitest'
import {
  computeAccountRef,
  computeInstallAccountRef,
} from './account-ref.js'

describe('daemon accountRef hashing', () => {
  it('produces deterministic 64-char hex without pipes and varies by salt and boundary', () => {
    const a = computeAccountRef({
      salt: 'salt-1',
      providerKey: 'anthropic',
      identity: 'org-123',
    })
    const b = computeAccountRef({
      salt: 'salt-1',
      providerKey: 'anthropic',
      identity: 'org-123',
    })
    const otherSalt = computeAccountRef({
      salt: 'salt-2',
      providerKey: 'anthropic',
      identity: 'org-123',
    })
    const splitShift = computeAccountRef({
      salt: 'salt-1',
      providerKey: 'anthropicorg',
      identity: '-123',
    })

    expect(a).toMatch(/^[a-f0-9]{64}$/)
    expect(a).not.toContain('|')
    expect(b).toBe(a)
    expect(otherSalt).not.toBe(a)
    expect(splitShift).not.toBe(a)
  })

  it('keys install accounts by machineId and configLocation', () => {
    const first = computeInstallAccountRef({
      salt: 'salt-1',
      providerKey: 'opencode',
      machineId: 'mach_1',
      configLocation: '/home/dev/.config/opencode',
    })
    const secondMachine = computeInstallAccountRef({
      salt: 'salt-1',
      providerKey: 'opencode',
      machineId: 'mach_2',
      configLocation: '/home/dev/.config/opencode',
    })

    expect(first).toMatch(/^[a-f0-9]{64}$/)
    expect(first).not.toBe(secondMachine)
  })
})
