import { z } from 'zod'

const allowedTeamIds = z
  .array(z.string().trim().min(1).max(100))
  .min(1)
  .max(50)
  .refine(
    (ids) => ids.length === new Set(ids).size,
    'Select each Team only once.'
  )
export const publicSharingPolicySchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.enum(['allow', 'off']), teamIds: z.tuple([]) }),
  z.strictObject({
    mode: z.literal('approved-lead-teams'),
    teamIds: allowedTeamIds,
  }),
])
export type PublicSharingPolicy = z.infer<typeof publicSharingPolicySchema>
