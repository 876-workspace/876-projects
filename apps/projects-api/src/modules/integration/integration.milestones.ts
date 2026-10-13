import { z } from 'zod'

export const milestoneParamsSchema = z.strictObject({
  milestoneId: z.string().trim().min(1),
})
