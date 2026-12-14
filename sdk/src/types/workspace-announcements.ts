import { z } from 'zod'

export const workspaceAnnouncementToneSchema = z.enum([
  'info',
  'success',
  'warning',
  'critical',
])
const epoch = z.number().int().positive().max(4102444800)

export const createWorkspaceAnnouncementSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .regex(/^[^\r\n]+$/)
    .max(80)
    .optional(),
  message: z
    .string()
    .trim()
    .regex(/^[^\r\n]+$/)
    .max(240),
  tone: workspaceAnnouncementToneSchema.default('info'),
  startsAt: epoch.optional(),
  endsAt: epoch.nullable().optional(),
  dismissible: z.boolean().default(true),
})
export type CreateWorkspaceAnnouncementInput = z.input<
  typeof createWorkspaceAnnouncementSchema
>

export const workspaceAnnouncementSchema = z.object({
  object: z.literal('projects.workspace-announcement'),
  id: z.string(),
  title: z.string().nullable(),
  message: z.string(),
  tone: workspaceAnnouncementToneSchema,
  dismissible: z.boolean(),
  startsAt: epoch,
  endsAt: epoch.nullable(),
  withdrawnAt: epoch.nullable(),
  createdAt: epoch,
})
export type WorkspaceAnnouncement = z.infer<typeof workspaceAnnouncementSchema>
export const workspaceAnnouncementsSchema = z.array(workspaceAnnouncementSchema)
