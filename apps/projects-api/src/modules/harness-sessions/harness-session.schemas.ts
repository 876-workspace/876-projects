import { z } from 'zod'

import {
  harnessSessionStatusSchema,
  executionMetadataSchema,
  presenceFailureCodeSchema,
} from '@876/projects/contracts'

export const sessionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1),
})

export const organizationSessionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const createSessionBodySchema = z.strictObject({
  projectId: z.string().trim().min(1).max(200).nullable().optional(),
  repositoryId: z.string().trim().min(1).max(200).nullable().optional(),
  userId: z.string().trim().min(1).max(200).nullable().optional(),
  harnessKey: z.string().trim().min(1).max(100).nullable().optional(),
  harnessVersion: z.string().trim().min(1).max(100).nullable().optional(),
  clientName: z.string().trim().min(1).max(200).nullable().optional(),
  clientVersion: z.string().trim().min(1).max(200).nullable().optional(),
  externalSessionId: z.string().trim().min(1).max(300).nullable().optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
  parentSessionId: z.string().trim().min(1).max(200).nullable().optional(),
  metadata: executionMetadataSchema.nullable().optional(),
  startedAt: z.number().int().nullable().optional(),
})

export const sessionStatusSchema = harnessSessionStatusSchema
export const presenceFailureBodySchema = z.strictObject({
  code: presenceFailureCodeSchema,
})
export const beginPresenceBodySchema = z.strictObject({
  executionId: z.string().min(1),
})
export const renewPresenceBodySchema = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{64}$/),
})

export type CreateSessionBody = z.infer<typeof createSessionBodySchema>
