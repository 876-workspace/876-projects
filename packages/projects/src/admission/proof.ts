import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

/**
 * Short-lived, signed cache of server admission truth (§4.5). The broker
 * holds proofs and verifies them offline during brief network blips; the
 * proof never substitutes for server truth and revokes immediately when the
 * observer incarnation (or capability revision) moves on. Key distribution
 * is a Phase 1 broker concern; these primitives take the key explicitly.
 */
export const admissionProofSchema = z.strictObject({
  version: z.literal(1),
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  runId: z.string().min(1),
  executionId: z.string().min(1),
  harnessSessionId: z.string().min(1),
  nativeSessionId: z.string().min(1),
  observerId: z.string().min(1),
  observerIncarnation: z.string().min(1),
  capabilityRevision: z.number().int().nonnegative(),
  issuedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
  signature: z.string().min(1),
})
export type AdmissionProof = z.infer<typeof admissionProofSchema>

export type UnsignedAdmissionProof = Omit<AdmissionProof, 'signature'>

const SIGNED_FIELDS = [
  'version',
  'organizationId',
  'projectId',
  'runId',
  'executionId',
  'harnessSessionId',
  'nativeSessionId',
  'observerId',
  'observerIncarnation',
  'capabilityRevision',
  'issuedAt',
  'expiresAt',
] as const

/** Canonical payload: fixed key order, no whitespace ambiguity. */
export function canonicalProofPayload(proof: UnsignedAdmissionProof): string {
  return SIGNED_FIELDS.map((field) => JSON.stringify(proof[field])).join('.')
}

export function signAdmissionProof(
  proof: UnsignedAdmissionProof,
  key: string | Uint8Array
): string {
  return createHmac('sha256', key)
    .update(canonicalProofPayload(proof), 'utf8')
    .digest('hex')
}

export type ProofVerification =
  | { valid: true; reason: 'ok' }
  | {
      valid: false
      reason:
        | 'bad-signature'
        | 'not-yet-valid'
        | 'expired'
        | 'incarnation-revoked'
        | 'revision-stale'
    }

export function verifyAdmissionProof(
  proof: AdmissionProof,
  key: string | Uint8Array,
  nowSec: number,
  expected?: {
    observerIncarnation?: string
    capabilityRevision?: number
  }
): ProofVerification {
  const { signature, ...unsigned } = proof
  const computed = signAdmissionProof(unsigned, key)
  if (
    signature.length !== computed.length ||
    !timingSafeEqual(
      Buffer.from(signature, 'utf8'),
      Buffer.from(computed, 'utf8')
    )
  )
    return { valid: false, reason: 'bad-signature' }
  if (nowSec < proof.issuedAt) return { valid: false, reason: 'not-yet-valid' }
  if (nowSec >= proof.expiresAt) return { valid: false, reason: 'expired' }
  if (
    expected?.observerIncarnation !== undefined &&
    proof.observerIncarnation !== expected.observerIncarnation
  )
    return { valid: false, reason: 'incarnation-revoked' }
  if (
    expected?.capabilityRevision !== undefined &&
    proof.capabilityRevision !== expected.capabilityRevision
  )
    return { valid: false, reason: 'revision-stale' }
  return { valid: true, reason: 'ok' }
}
