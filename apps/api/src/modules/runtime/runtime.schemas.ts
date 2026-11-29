import { z } from 'zod'
import { runtimeObserverRegistrationSchema } from '@876/projects/contracts'
import { runtimeEventIngestSchema } from '@876/projects/runtime/envelope'

const NON_BLANK_OBSERVER_FIELDS = [
  'projectId',
  'externalSessionId',
  'harnessKey',
  'adapterInstanceId',
  'machineId',
  'executionId',
  'harnessSessionId',
  'issueId',
] as const

export const registerObserverBodySchema =
  runtimeObserverRegistrationSchema.superRefine((body, ctx) => {
    for (const field of NON_BLANK_OBSERVER_FIELDS) {
      const value = body[field]
      if (typeof value === 'string' && value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'Must not be blank.',
        })
      }
    }
  })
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
    machineId: z.string().min(1).max(200).nullable().optional(),
    harnessVersion: z.string().max(100).nullable().optional(),
  })
  .strict()
export type ClaimBindingBody = z.infer<typeof claimBindingBodySchema>

export const ingestEventsBodySchema = z
  .object({
    events: z.array(runtimeEventIngestSchema).min(1).max(200),
  })
  .strict()
export type IngestEventsBody = z.infer<typeof ingestEventsBodySchema>

export const OBSERVER_CREDENTIAL_SCOPES = ['runtime:ingest'] as const
