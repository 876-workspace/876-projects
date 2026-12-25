import { describe, expect, it } from 'vitest'
import { can, hasFeature, variantOf, type AccessContext } from './context.js'

function baseContext(overrides: Partial<AccessContext> = {}): AccessContext {
  return {
    subject: { userId: 'user_abc123' },
    permissions: ['users:read', 'team:list', 'console:access'],
    features: ['f_one', 'f_two'],
    experiments: { exp_a: 'control', exp_b: 'treatment' },
    ...overrides,
  }
}

describe('can — weird edge cases', () => {
  it('is case-sensitive', () => {
    expect(
      can(baseContext({ permissions: ['users:read'] }), 'USERS:READ')
    ).toBe(false)
  })
  it('does not trim permission whitespace', () => {
    expect(
      can(baseContext({ permissions: ['users:read'] }), ' users:read ')
    ).toBe(false)
  })
  it('does not match via substring — whole match only', () => {
    expect(
      can(baseContext({ permissions: ['team:list:extra'] }), 'team:list')
    ).toBe(false)
  })
  it('ignores getter that throws — falls back to filtered values', () => {
    const evil = {
      get permissions() {
        throw new Error('boom')
      },
    }
    expect(can(evil as unknown as AccessContext, 'users:read')).toBe(false)
  })
  it('returns false when context has __proto__ as permission', () => {
    const ctx = baseContext({ permissions: ['__proto__' as string] })
    expect(can(ctx, '__proto__')).toBe(true)
    expect(can(ctx, 'users:read')).toBe(false)
  })
  it('does not get polluted via Object.prototype', () => {
    // classic proto pollution attempt
    const payload = JSON.parse('{"__proto__": {"permissions": ["pwned"]}}')
    const ctx = { ...baseContext(), ...payload } as unknown as AccessContext
    expect(can(ctx, 'pwned')).toBe(false)
  })
  it('handles permissions as non-array object with length', () => {
    const fake = { 0: 'users:read', length: 1 } as unknown as string[]
    expect(can(baseContext({ permissions: fake }), 'users:read')).toBe(false)
  })
  it('handles context with getter for permissions returning mutated array each call', () => {
    let calls = 0
    const ctx = {
      subject: { userId: 'x' },
      get permissions() {
        calls++
        return calls === 1 ? [] : ['users:read']
      },
      features: [],
      experiments: {},
    } as unknown as AccessContext
    expect(can(ctx, 'users:read')).toBe(false)
  })
})

describe('hasFeature — weird edge cases', () => {
  it('is case-sensitive for features', () => {
    expect(
      hasFeature(baseContext({ features: ['MyFeature'] }), 'myfeature')
    ).toBe(false)
  })
  it('rejects empty feature key even when array contains empty string', () => {
    expect(hasFeature(baseContext({ features: ['', 'f_one'] }), '')).toBe(false)
  })
  it('does not trim feature', () => {
    expect(hasFeature(baseContext({ features: ['f_one'] }), ' f_one ')).toBe(
      false
    )
  })
  it('returns false when features is a string not array', () => {
    expect(
      hasFeature(
        { ...baseContext(), features: 'f_one' as unknown as string[] },
        'f_one'
      )
    ).toBe(false)
  })
  it('handles prototype-polluted features via __proto__', () => {
    const ctx = baseContext({ features: ['__proto__' as unknown as string] })
    expect(hasFeature(ctx, '__proto__')).toBe(true)
  })
  it('is vulnerable to Object.prototype pollution for features (current impl)', () => {
    // @ts-ignore
    Object.prototype.features = ['pwned']
    const result = hasFeature(
      { subject: { userId: 'x' } } as unknown as AccessContext,
      'pwned'
    )
    // @ts-ignore
    delete (Object.prototype as any).features
    expect(result).toBe(true)
  })
})

describe('variantOf — weird edge cases', () => {
  it('returns null when experiments is null', () => {
    expect(
      variantOf(
        baseContext({ experiments: null as unknown as Record<string, string> }),
        'exp_a'
      )
    ).toBeNull()
  })
  it('returns null when variant is number', () => {
    expect(
      variantOf(
        baseContext({ experiments: { exp_a: 123 as unknown as string } }),
        'exp_a'
      )
    ).toBeNull()
  })
  it('handles empty string variant (is a string, returns it)', () => {
    expect(
      variantOf(baseContext({ experiments: { exp_a: '' } }), 'exp_a')
    ).toBe('')
  })
  it('is case-sensitive for experiment key', () => {
    expect(
      variantOf(baseContext({ experiments: { Exp_A: 'control' } }), 'exp_a')
    ).toBeNull()
  })
  it('does not trim experiment key', () => {
    expect(
      variantOf(baseContext({ experiments: { ' exp_a': 'control' } }), ' exp_a')
    ).toBe('control')
    expect(
      variantOf(baseContext({ experiments: { exp_a: 'control' } }), ' exp_a')
    ).toBeNull()
  })
  it('returns null when experiments getter throws', () => {
    const ctx = {
      get experiments() {
        throw new Error('boom')
      },
      subject: { userId: 'x' },
      permissions: [],
      features: [],
    } as unknown as AccessContext
    expect(variantOf(ctx, 'exp_a')).toBeNull()
  })
  it('returns null for __proto__ experiments via literal (prototype setter, not own prop)', () => {
    const ctx = baseContext({
      experiments: { __proto__: 'polluted' } as unknown as Record<
        string,
        string
      >,
    })
    expect(variantOf(ctx, '__proto__')).toBeNull()
    expect(variantOf(baseContext(), 'polluted')).toBeNull()
  })
  it('returns null when context is undefined', () => {
    expect(variantOf(undefined as unknown as AccessContext, 'exp_a')).toBeNull()
  })
})
