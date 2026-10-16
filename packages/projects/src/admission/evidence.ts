import { z } from 'zod'

/** Broker evidence is authenticated by the observer's current credential. */
export const runtimeAdmissionEvidenceSchema = z.strictObject({
  executionId: z.string().min(1).max(200),
  harnessSessionId: z.string().min(1).max(200),
  nativeSessionId: z.string().min(1).max(300),
  hostIdentity: z.string().min(1).max(500),
  observerIncarnation: z.string().min(1).max(200),
  revision: z.number().int().positive(),
  harnessVersion: z.string().min(1).max(100).nullable(),
  processAlive: z.boolean(),
  guardGeneration: z.string().min(1).max(200),
  guardHelloSeen: z.boolean(),
  guardPreToolSeen: z.boolean(),
  guardBypassDetected: z.boolean(),
  hookState: z.enum(['ok', 'untrusted', 'disabled']).nullable(),
  capabilityRevision: z.number().int().nonnegative(),
})
export type RuntimeAdmissionEvidence = z.infer<typeof runtimeAdmissionEvidenceSchema>

export const harnessCertificationSchema = z.strictObject({
  harnessKey: z.string().min(1).max(100),
  exactVersion: z.string().min(1).max(100).refine(v => v !== 'unclaimed'),
  level: z.enum(['L1', 'L2', 'L3']),
  suiteVersion: z.string().min(1).max(100),
  evidenceUrl: z.url(),
  realHarness: z.literal(true),
  allFailuresDenied: z.boolean(),
  boundaryProven: z.boolean(),
  signature: z.string().min(1).max(2000),
}).refine(v => v.level === 'L1' || v.allFailuresDenied, {
  message: 'Guarded certification requires every injected failure to deny or hold.',
}).refine(v => v.level !== 'L3' || v.boundaryProven, {
  message: 'L3 requires a proven independent enforcement boundary.',
})
export type HarnessCertification = z.infer<typeof harnessCertificationSchema>
