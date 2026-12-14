import { z } from 'zod'

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const labelParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  labelId: z.string().trim().min(1),
})

export const createLabelBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().min(1).optional(),
  description: z.string().trim().nullable().optional(),
  parentId: z.string().trim().min(1).nullable().optional(),
  isGroup: z.boolean().optional(),
})

export const labelListQuerySchema = z.strictObject({
  include_archived: z.enum(['true', 'false']).optional(),
})

export const labelMoveQuerySchema = z.strictObject({
  resolve: z.enum(['keep-latest']).optional(),
})

export const updateLabelBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(60).optional(),
    color: z.string().trim().min(1).optional(),
    description: z.string().trim().nullable().optional(),
    parentId: z.string().trim().min(1).nullable().optional(),
    isGroup: z.boolean().optional(),
    position: z.number().int().min(0).max(99999).optional(),
    archived: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .refine((data) => data.archived === undefined || Object.keys(data).length === 1, {
    message: 'Change the archive status separately from other label settings',
  })

export type CreateLabelBody = z.infer<typeof createLabelBodySchema>
export type UpdateLabelBody = z.infer<typeof updateLabelBodySchema>
