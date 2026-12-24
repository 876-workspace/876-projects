import { z } from 'zod'

export const directoryMemberSchema = z.object({
  userId: z.string(),
  membershipId: z.string(),
  name: z.string(),
  organizationRole: z.string(),
  projectRole: z.string().nullable(),
  position: z.string().nullable(),
})
export type DirectoryMember = z.infer<typeof directoryMemberSchema>

export const directoryMembersQuerySchema = z.strictObject({
  project: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Project ID or key to limit the list to its explicit members.'),
  q: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Text to search for in member names.'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe('Maximum members to return (1 to 100).'),
  startingAfter: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Member ID to page after when continuing a list.'),
})
export type DirectoryMembersQuery = {
  project?: string
  q?: string
  limit?: number
  startingAfter?: string
}

export const directoryMembersListSchema = z.object({
  members: z.array(directoryMemberSchema),
  nextStartingAfter: z.string().nullable(),
  directoryIncomplete: z.boolean(),
})
