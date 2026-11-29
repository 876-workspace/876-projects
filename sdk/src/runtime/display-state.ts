import { z } from 'zod'
/**
 * Central Live display-state vocabulary (P12). One pure function,
 * computed on the server; web, API, MCP and mobile consume the same
 * displayState, reasonCode and evidence. No telemetry state may
 * implicitly complete or fail a Projects Run.
 */
export const executionDisplayStateSchema = z.enum([
  'completed',
  'failed',
  'canceled',
  'interrupted',
  'blocked',
  'paused',
  'needs-approval',
  'quota-exhausted',
  'verifying',
  'working',
  'starting',
  'idle',
  'quiet',
  'telemetry-blind',
  'telemetry-degraded',
  'telemetry-lost',
  'unconfirmed-abandoned',
])
export type ExecutionDisplayState = z.infer<typeof executionDisplayStateSchema>

export const observerHealthSchema = z.enum([
  'starting',
  'healthy',
  'blind',
  'degraded',
  'lost',
  'stopped',
  'unsupported',
])
export type ObserverHealth = z.infer<typeof observerHealthSchema>

export const nativeSessionStateSchema = z.enum([
  'starting',
  'active',
  'awaiting-input',
  'idle',
  'ended',
  'unknown',
])
export type NativeSessionState = z.infer<typeof nativeSessionStateSchema>

export const displayEvidenceSchema = z.object({
  kind: z.string(),
  at: z.number().nullable().optional(),
  detail: z.string().nullable().optional(),
})
export type DisplayEvidence = z.infer<typeof displayEvidenceSchema>

export const executionDisplayStateDetailSchema = z.object({
  state: executionDisplayStateSchema,
  reasonCode: z.string(),
  evidence: z.array(displayEvidenceSchema),
})
export type ExecutionDisplayStateDetail = z.infer<
  typeof executionDisplayStateDetailSchema
>
