import { z } from 'zod'

const propertyKey = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const group = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1).max(80),
  area: z.enum(['main', 'sidebar']),
  propertyKeys: z.array(propertyKey).max(100),
})

export const customRecordDetailLayoutSchema = z
  .strictObject({
    pinned: z.array(propertyKey).max(8),
    hidden: z.array(propertyKey).max(100),
    groups: z.array(group).max(12),
  })
  .superRefine((data, ctx) => {
    if (new Set(data.groups.map(({ id }) => id)).size !== data.groups.length)
      ctx.addIssue({
        code: 'custom',
        path: ['groups'],
        message: 'Group IDs must be unique.',
      })
    const assigned = [
      ...data.pinned,
      ...data.hidden,
      ...data.groups.flatMap(({ propertyKeys }) => propertyKeys),
    ]
    if (new Set(assigned).size !== assigned.length)
      ctx.addIssue({
        code: 'custom',
        path: ['groups'],
        message: 'Assign each property to at most one place.',
      })
  })
export type CustomRecordDetailLayout = z.infer<
  typeof customRecordDetailLayoutSchema
>

export const updateCustomRecordDetailLayoutSchema = z.strictObject({
  expectedVersion: z.number().int().positive(),
  detailLayout: customRecordDetailLayoutSchema.nullable(),
})
export type UpdateCustomRecordDetailLayout = z.infer<
  typeof updateCustomRecordDetailLayoutSchema
>
