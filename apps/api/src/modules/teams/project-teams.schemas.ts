import { z } from 'zod'

export const projectTeamInputSchema = z.strictObject({
  teamId: z.string().trim().min(1),
  role: z.enum(['lead', 'contributor']).default('contributor'),
})

export const projectTeamRoleSchema = z.strictObject({
  role: z.enum(['lead', 'contributor']),
})
