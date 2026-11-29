import { z } from 'zod'

export const runtimeCapabilitiesSchema = z.object({
  transcriptUpload: z.boolean(),
  remoteContinue: z.boolean(),
  cloudRunners: z.boolean(),
  modelGuidance: z.boolean(),
  traceRetentionDays: z.number().nullable(),
})

export type RuntimeCapabilities = z.infer<typeof runtimeCapabilitiesSchema>
