import { z } from 'zod'
import { observerCapabilitiesSchema } from '@876/projects/runtime/capabilities'
import { runtimeEventIngestSchema } from '@876/projects/runtime/envelope'

export const registerObserverBodySchema = z
  .object({
    projectId: z.string().min(1).max(200).nullable().optional(),
    externalSessionId: z.string().min(1).max(300),
    harnessKey: z.string().min(1).max(100),
    harnessVersion: z.string().max(100).nullable().optional(),
    adapterInstanceId: z.string().min(1).max(300).optional(),
    capabilities: observerCapabilitiesSchema.optional(),
  })
  .strict()
export type RegisterObserverBody = z.infer<typeof registerObserverBodySchema>

export const observerHeartbeatBodySchema = z
  .object({
    recognizedEventsTotal: z.number().int().min(0).optional(),
    recognizedByClass: z.record(z.string(), z.number().int().min(0)).optional(),
    malformedEventsTotal: z.number().int().min(0).optional(),
    lastRecognizedEventAt: z.number().int().nullable().optional(),
  })
  .strict()
export type ObserverHeartbeatBody = z.infer<typeof observerHeartbeatBodySchema>

export const mintObserverCredentialBodySchema = z
  .object({
    ttlSeconds: z
      .number()
      .int()
      .min(60)
      .max(24 * 3600)
      .optional(),
  })
  .strict()
export type MintObserverCredentialBody = z.infer<
  typeof mintObserverCredentialBodySchema
>

export const claimBindingBodySchema = z
  .object({
    executionId: z.string().min(1).max(200),
    harnessSessionId: z.string().min(1).max(200).nullable().optional(),
  })
  .strict()
export type ClaimBindingBody = z.infer<typeof claimBindingBodySchema>

export const claimBindingRouteBodySchema = claimBindingBodySchema
  .extend({
    externalSessionId: z.string().min(1).max(300),
  })
  .strict()
export type ClaimBindingRouteBody = z.infer<typeof claimBindingRouteBodySchema>

export const ingestEventsBodySchema = z
  .object({
    events: z.array(runtimeEventIngestSchema).min(1).max(200),
  })
  .strict()
export type IngestEventsBody = z.infer<typeof ingestEventsBodySchema>

export const OBSERVER_CREDENTIAL_SCOPES = ['runtime:ingest'] as const

export const reconcileScopeBodySchema = z
  .object({
    runId: z.string().min(1).max(200).optional(),
    executionIds: z.array(z.string().min(1).max(200)).max(50).optional(),
    dryRun: z.boolean().optional(),
  })
  .strict()
  .refine((body) => body.runId ?? body.executionIds?.length, {
    message: 'Reconciliation needs a scope: runId or executionIds.',
  })
export type ReconcileScopeBody = z.infer<typeof reconcileScopeBodySchema>
