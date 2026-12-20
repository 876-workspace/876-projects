import { describe, expect, it } from 'vitest'

import {
  DELEGATION_REJECT_REASONS,
} from '@876/projects'

import type { RexLaunchErrorKind } from '../../runtimes/rex-runner.js'
import {
  endReasonFor,
  rejectReasonForRexError,
  rejectReasonForStartCode,
} from './reject-reasons.js'

describe('reject reasons', () => {
  it('maps start codes onto the three reasons', () => {
    expect(rejectReasonForStartCode('policy-refused')).toBe('unauthorized')
    expect(rejectReasonForStartCode('access-unverified')).toBe('unauthorized')
    expect(rejectReasonForStartCode('auth-required')).toBe('invalid-credentials')
    expect(rejectReasonForStartCode('invalid-model')).toBe('invalid-config')
    expect(rejectReasonForStartCode('usage-exhausted')).toBeUndefined()
    expect(rejectReasonForStartCode(undefined)).toBeUndefined()
  })

  it('maps every Rex launch error kind onto a known reason', () => {
    const kinds: RexLaunchErrorKind[] = [
      'rex-unavailable',
      'rex-incompatible',
      'environment-invalid',
      'dependency-failed',
      'rex-launch-rejected',
    ]
    for (const kind of kinds)
      expect(DELEGATION_REJECT_REASONS).toContain(rejectReasonForRexError(kind))
  })

  it('maps preflight codes onto end reasons', () => {
    expect(endReasonFor('auth-required')).toBe('auth')
    expect(endReasonFor('policy-refused')).toBe('permission-denied')
    expect(endReasonFor('access-unsupported')).toBe('permission-denied')
    expect(endReasonFor(undefined)).toBe('crashed')
  })
})
