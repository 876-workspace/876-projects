import { z } from 'zod'

export const statisticsParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})
