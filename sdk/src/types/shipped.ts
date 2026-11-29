import { z } from 'zod'

export const shippedStateSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('waiting') }),
  z.object({ state: z.literal('staging') }),
  z.object({
    state: z.literal('shipped'),
    unit: z.string(),
    version: z.string(),
    at: z.number(),
  }),
])
export type ShippedState = z.infer<typeof shippedStateSchema>
