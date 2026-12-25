import { describe, expect, it } from 'vitest'

import { resolveCapabilities } from './capabilities.js'

describe('resolveCapabilities', () => {
  it.each([
    ['consumer', true, true, false, true, 'sign-in'],
    ['enterprise', false, true, false, false, 'sign-in'],
    ['business-onboarding', true, false, true, false, 'sign-up'],
  ] as const)(
    'returns the correct flow policy for %s',
    (
      mode,
      allowSignUp,
      allowRecover,
      collectsOrg,
      allowMagicOtp,
      defaultIntent
    ) => {
      expect(resolveCapabilities(mode)).toEqual({
        allowSignUp,
        allowRecover,
        collectsOrg,
        allowMagicOtp,
        defaultIntent,
      })
    }
  )
})
