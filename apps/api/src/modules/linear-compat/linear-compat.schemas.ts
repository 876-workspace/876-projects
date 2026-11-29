import { z } from 'zod'

export const linearCompatRequestSchema = z.strictObject({
  query: z.string().min(1).max(100_000),
  variables: z.record(z.string(), z.unknown()).nullish().transform((v) => v ?? undefined),
  operationName: z.string().min(1).nullish().transform((v) => v ?? undefined),
})

export type LinearCompatRequest = z.infer<typeof linearCompatRequestSchema>
