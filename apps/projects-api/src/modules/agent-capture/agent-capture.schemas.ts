import { z } from 'zod'

import {
  agentArtifactCaptureFailInputSchema,
  agentArtifactCaptureFinalizeInputSchema,
  agentArtifactCaptureInitInputSchema,
} from '@876/projects/contracts'

export const organizationCaptureParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const captureParamsSchema = organizationCaptureParamsSchema.extend({
  captureId: z.string().trim().min(1),
})

export const runCaptureParamsSchema = organizationCaptureParamsSchema.extend({
  runId: z.string().trim().min(1),
})

export const artifactReadParamsSchema = runCaptureParamsSchema.extend({
  kind: z.enum(['transcript', 'trace']),
  artifactId: z.string().trim().min(1),
})

export const transcriptSearchParamsSchema = runCaptureParamsSchema.extend({
  transcriptId: z.string().trim().min(1),
})

export const traceEventsParamsSchema = runCaptureParamsSchema.extend({
  traceId: z.string().trim().min(1),
})

export const artifactReadQuerySchema = z.strictObject({
  actorUserId: z.string().trim().min(1),
  action: z.enum(['view', 'download']).optional(),
})

const queryLimit = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)

export const transcriptSearchQuerySchema = z.strictObject({
  actorUserId: z.string().trim().min(1),
  query: z.string().trim().min(1).max(200),
  limit: queryLimit.pipe(z.number().int().min(1).max(20)).optional(),
})

export const traceEventsQuerySchema = z.strictObject({
  actorUserId: z.string().trim().min(1),
  event: z.string().trim().min(1).max(80).optional(),
  tool: z.string().trim().min(1).max(120).optional(),
  agentId: z.string().trim().min(1).max(200).optional(),
  failedOnly: z.enum(['0', '1']).optional(),
  from: queryLimit.pipe(z.number().int().nonnegative()).optional(),
  to: queryLimit.pipe(z.number().int().nonnegative()).optional(),
  limit: queryLimit.pipe(z.number().int().min(1).max(100)).optional(),
})

export const captureProjectParamsSchema =
  organizationCaptureParamsSchema.extend({
    projectId: z.string().trim().min(1),
  })

export const captureInitBodySchema = agentArtifactCaptureInitInputSchema
export const captureFinalizeBodySchema = agentArtifactCaptureFinalizeInputSchema
export const captureFailBodySchema = agentArtifactCaptureFailInputSchema

export type CaptureInitBody = z.infer<typeof captureInitBodySchema>
export type CaptureFinalizeBody = z.infer<typeof captureFinalizeBodySchema>
export type CaptureFailBody = z.infer<typeof captureFailBodySchema>
