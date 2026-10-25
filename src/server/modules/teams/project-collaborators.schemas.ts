import { z } from 'zod'

export const projectCollaboratorRoleSchema = z.enum([
  'lead',
  'editor',
  'viewer',
])
export const projectCollaboratorInputSchema = z.strictObject({
  membershipId: z.string().trim().min(1),
  role: projectCollaboratorRoleSchema.default('editor'),
})
export const projectCollaboratorRoleInputSchema = z.strictObject({
  role: projectCollaboratorRoleSchema,
})
