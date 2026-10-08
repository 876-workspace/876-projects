import { z } from 'zod'

export const homeDashboardParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})
