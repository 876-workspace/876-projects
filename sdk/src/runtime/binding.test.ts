import { describe, expect, it } from 'vitest'
import {
  decideBindingClaim,
  isUnboundEventEligible,
  type RuntimeSessionBinding,
} from './binding.js'

function binding(overrides: Partial<RuntimeSessionBinding> = {}) {
  return {
    id: 'rtbind_1',
    organizationId: 'org_1',
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessSessionId: null,
    executionId: null,
    bindingGeneration: 0,
    observerInstanceId: 'rtobs_1',
    boundAt: 1000,
    endedAt: null,
    ...overrides,
  }
}

describe('decideBindingClaim', () => {
  it('starts generation zero when no binding exists', () => {
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_1',
        harnessSessionId: null,
        executionId: 'agex_1',
        current: null,
      })
    ).toEqual({ action: 'create', bindingGeneration: 0 })
  })

  it('reuses the binding for the same live execution', () => {
    const current = binding({ executionId: 'agex_1' })
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_1',
        harnessSessionId: null,
        executionId: 'agex_1',
        current,
      })
    ).toEqual({ action: 'reuse', binding: current })
  })

  it('mints a new generation when an execution claims an unbound session', () => {
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_1',
        harnessSessionId: null,
        executionId: 'agex_1',
        current: binding(),
      })
    ).toEqual({ action: 'create', bindingGeneration: 1 })
  })

  it('mints a new generation after takeover of an ended binding', () => {
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_1',
        harnessSessionId: null,
        executionId: 'agex_2',
        current: binding({ executionId: 'agex_1', endedAt: 1050 }),
      })
    ).toEqual({ action: 'create', bindingGeneration: 1 })
  })

  it('rejects a second live execution on the same binding', () => {
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_1',
        harnessSessionId: null,
        executionId: 'agex_2',
        current: binding({ executionId: 'agex_1' }),
      })
    ).toEqual({ action: 'reject', reason: 'binding-execution-conflict' })
  })

  it('rejects claims for a different native session', () => {
    expect(
      decideBindingClaim({
        now: 1100,
        externalSessionId: 'native_2',
        harnessSessionId: null,
        executionId: 'agex_1',
        current: binding({ executionId: 'agex_1' }),
      })
    ).toEqual({ action: 'reject', reason: 'binding-session-mismatch' })
  })
})

describe('isUnboundEventEligible', () => {
  it('associates in-window events from the same generation once', () => {
    const current = binding({ bindingGeneration: 1 })
    expect(
      isUnboundEventEligible(
        {
          externalSessionId: 'native_1',
          bindingGeneration: 1,
          occurredAt: 1000,
        },
        current,
        2000
      )
    ).toBe(true)
  })

  it('excludes other generations, sessions, and expired events', () => {
    const current = binding({ bindingGeneration: 1 })
    expect(
      isUnboundEventEligible(
        {
          externalSessionId: 'native_1',
          bindingGeneration: 0,
          occurredAt: 1000,
        },
        current,
        2000
      )
    ).toBe(false)
    expect(
      isUnboundEventEligible(
        {
          externalSessionId: 'native_2',
          bindingGeneration: 1,
          occurredAt: 1000,
        },
        current,
        2000
      )
    ).toBe(false)
    expect(
      isUnboundEventEligible(
        {
          externalSessionId: 'native_1',
          bindingGeneration: 1,
          occurredAt: 1000,
        },
        current,
        1000 + 24 * 3600 + 1
      )
    ).toBe(false)
  })
})
