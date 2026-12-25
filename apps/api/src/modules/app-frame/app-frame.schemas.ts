import { z } from 'zod'

export const appFrameParamsSchema = z.object({
  organizationId: z.string().min(1),
})

export const appFrameQuerySchema = z.object({
  /** The signed-in person: whose notifications and preferences are read. */
  userId: z.string().min(1),
})
