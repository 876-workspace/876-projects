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
    .describe('Project ID or key; limits the list to its members.'),
  q: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Name or part of a name to look for.'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe('Maximum members to return (1-100).'),
  startingAfter: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Cursor from nextStartingAfter of the page before.'),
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
