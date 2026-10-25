import { z } from 'zod'

export const goalParamsSchema = z.strictObject({
  goalId: z.string().trim().min(1),
})
