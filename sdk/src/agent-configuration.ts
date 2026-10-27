import { z } from 'zod'

export const agentFeaturesSchema = z
  .object({
    liveSessions: z.boolean(),
    goals: z.boolean(),
    cycles: z.boolean(),
    timeTracking: z.boolean(),
    captures: z.boolean(),
    transcriptCapture: z.boolean(),
  })
  .strict()

export type AgentFeatures = z.infer<typeof agentFeaturesSchema>

export const agentConfigurationSchema = z
  .object({
    organizationId: z.string(),
    userId: z.string().nullable(),
    role: z.string(),
    features: agentFeaturesSchema,
  })
  .strict()

export type AgentConfiguration = z.infer<typeof agentConfigurationSchema>
