import { describe, expect, it } from 'vitest'
import {
  signAdmissionProof,
  verifyAdmissionProof,
  type UnsignedAdmissionProof,
} from './proof'

const KEY = 'test-proof-key-do-not-use-in-production'
const NOW = 1_792_123_456

function unsigned(overrides: Partial<UnsignedAdmissionProof> = {}) {
  return {
    version: 1 as const,
    organizationId: 'org_1',
    projectId: 'prj_1',
    runId: 'imprun_1',
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    nativeSessionId: 'native_1',
    observerId: 'rtobs_1',
    observerIncarnation: 'inc_1',
    capabilityRevision: 7,
    issuedAt: NOW - 10,
    expiresAt: NOW + 20,
    ...overrides,
  }
}

function signedProof(overrides: Partial<UnsignedAdmissionProof> = {}) {
  const body = unsigned(overrides)
  return { ...body, signature: signAdmissionProof(body, KEY) }
}

describe('admission proofs', () => {
  it('round-trips a fresh proof offline', () => {
    expect(verifyAdmissionProof(signedProof(), KEY, NOW)).toEqual({
      valid: true,
      reason: 'ok',
    })
  })

  it('rejects an expired proof', () => {
    const proof = signedProof({ expiresAt: NOW })
    expect(verifyAdmissionProof(proof, KEY, NOW)).toEqual({
      valid: false,
      reason: 'expired',
    })
  })

  it('rejects a proof used before issuance (clock skew)', () => {
    const proof = signedProof({ issuedAt: NOW + 5, expiresAt: NOW + 30 })
    expect(verifyAdmissionProof(proof, KEY, NOW)).toEqual({
      valid: false,
      reason: 'not-yet-valid',
    })
  })

  it('rejects any tampered binding field', () => {
    const proof = signedProof()
    const tampered = { ...proof, executionId: 'agex_attacker' }
    expect(verifyAdmissionProof(tampered, KEY, NOW)).toEqual({
      valid: false,
      reason: 'bad-signature',
    })
  })

  it('rejects the wrong key', () => {
    expect(verifyAdmissionProof(signedProof(), 'wrong-key', NOW)).toEqual({
      valid: false,
      reason: 'bad-signature',
    })
  })

  it('revokes immediately when the observer incarnation moved on', () => {
    const proof = signedProof()
    expect(
      verifyAdmissionProof(proof, KEY, NOW, { observerIncarnation: 'inc_2' })
    ).toEqual({ valid: false, reason: 'incarnation-revoked' })
  })

  it('revokes when the capability revision moved on', () => {
    const proof = signedProof()
    expect(
      verifyAdmissionProof(proof, KEY, NOW, { capabilityRevision: 8 })
    ).toEqual({ valid: false, reason: 'revision-stale' })
  })

  it('accepts a matching incarnation and revision pin', () => {
    const proof = signedProof()
    expect(
      verifyAdmissionProof(proof, KEY, NOW, {
        observerIncarnation: 'inc_1',
        capabilityRevision: 7,
      })
    ).toEqual({ valid: true, reason: 'ok' })
  })
})
