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

export const agentRoutingPolicySchema = z.strictObject({
  harnessOrder: z.array(z.string().min(1).max(100)).max(50).default([]),
  modelsByHarness: z
    .record(z.string().min(1).max(100), z.string().min(1).max(200))
    .default({}),
  routesByRole: z
    .record(
      z.string().min(1).max(100),
      z
        .array(
          z.strictObject({
            model: z.string().min(1).max(200),
            effort: z.string().min(1).max(40).optional(),
            harness: z.string().min(1).max(100).optional(),
          })
        )
        .max(20)
    )
    .default({}),
})
export const resolvedAgentRoutingSchema = z.strictObject({
  policy: agentRoutingPolicySchema,
  resolvedModels: z.record(z.string(), z.string()),
})
export type AgentRoutingPolicy = z.infer<typeof agentRoutingPolicySchema>
export type AgentRoutingPolicyInput = z.input<typeof agentRoutingPolicySchema>
export type ResolvedAgentRouting = z.infer<typeof resolvedAgentRoutingSchema>

export const agentConfigurationSchema = z
  .object({
    organizationId: z.string(),
    userId: z.string().nullable(),
    role: z.string(),
    features: agentFeaturesSchema,
  })
  .strict()

export type AgentConfiguration = z.infer<typeof agentConfigurationSchema>
