import { z } from 'zod'

import {
  harnessSessionStatusSchema,
  executionMetadataSchema,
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

export type CreateSessionBody = z.infer<typeof createSessionBodySchema>
