import { z } from 'zod'

const ref = z.string().trim().min(1).max(128)
export const issueDraftFieldsSchema = z.strictObject({
  title: z.string().max(300),
  description: z.string().max(30_000).nullable(),
  projectId: ref.nullable(),
  teamId: ref.nullable(),
  templateId: ref.nullable(),
  status: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .nullable(),
  priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']),
  assigneeUserId: ref.nullable(),
  dueDate: z.number().int().nullable(),
})

export const issueDraftSchema = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
  updatedAt: z.number().int().nonnegative(),
  fields: issueDraftFieldsSchema,
})
export const issueDraftPublishingSchema = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
})
export const issueDraftsListSchema = z.strictObject({
  items: z.array(
    issueDraftSchema.omit({ fields: true }).extend({ title: z.string() })
  ),
  next: z.uuid().nullable(),
})
export type IssueDraftFields = z.infer<typeof issueDraftFieldsSchema>
export type IssueDraft = z.infer<typeof issueDraftSchema>
export type IssueDraftPublishing = z.infer<typeof issueDraftPublishingSchema>
