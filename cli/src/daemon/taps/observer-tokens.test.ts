import { describe, expect, it } from 'vitest'

import { ObserverTokens, type ObserverCredential } from './observer-tokens.js'

function createCredential(
  overrides: Partial<ObserverCredential> = {}
): ObserverCredential {
  return {
    id: 'rtcred_1',
    token: 'pjrt_secret_token_1',
    expiresAt: 1_800_000_000,
    ...overrides,
  }
}

describe('ObserverTokens', () => {
  it('returns undefined when no credential is stored for an observer', () => {
    const tokens = new ObserverTokens()

    const found = tokens.get('rtobs_missing')

    expect(found).toBeUndefined()
  })

  it('stores and retrieves credentials per observer id', () => {
    const tokens = new ObserverTokens()
    const first = createCredential({ id: 'rtcred_1', token: 'pjrt_one' })
    const second = createCredential({
      id: 'rtcred_2',
      token: 'pjrt_two',
      expiresAt: 1_800_003_600,
    })

    tokens.set('rtobs_1', first)
    tokens.set('rtobs_2', second)

    expect(tokens.get('rtobs_1')).toEqual(first)
    expect(tokens.get('rtobs_2')).toEqual(second)
  })

  it('overwrites an existing credential when set is called again', () => {
    const tokens = new ObserverTokens()
    const initial = createCredential({ id: 'rtcred_1', token: 'pjrt_initial' })
    const rotated = createCredential({ id: 'rtcred_2', token: 'pjrt_rotated' })

    tokens.set('rtobs_1', initial)
    tokens.set('rtobs_1', rotated)

    expect(tokens.get('rtobs_1')).toEqual(rotated)
  })

  it('forgets only the targeted observer credential', () => {
    const tokens = new ObserverTokens()
    const first = createCredential({ id: 'rtcred_1', token: 'pjrt_one' })
    const second = createCredential({ id: 'rtcred_2', token: 'pjrt_two' })
    tokens.set('rtobs_1', first)
    tokens.set('rtobs_2', second)

    tokens.forget('rtobs_1')

    expect(tokens.get('rtobs_1')).toBeUndefined()
    expect(tokens.get('rtobs_2')).toEqual(second)
  })

  it('ignores forget for an unknown observer id', () => {
    const tokens = new ObserverTokens()

    tokens.forget('rtobs_unknown')

    expect(tokens.get('rtobs_unknown')).toBeUndefined()
  })
})
