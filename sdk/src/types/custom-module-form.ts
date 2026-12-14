import { z } from 'zod'
import { customModuleFieldSchema } from '../types.js'

export const customModuleFormConfigInputSchema = z.strictObject({
  enabled: z.boolean(),
  heading: z.string().trim().min(1).max(160),
  instructions: z.string().trim().max(1500).nullable(),
})
export type CustomModuleFormConfigInput = z.infer<
  typeof customModuleFormConfigInputSchema
>

export const customModuleFormConfigSchema =
  customModuleFormConfigInputSchema.extend({
    revision: z.uuid(),
  })
export const customModuleFormConfigResultSchema = z.object({
  form: customModuleFormConfigSchema.nullable(),
})

export const customModuleFormSchema = z.object({
  moduleId: z.string(),
  form: customModuleFormConfigSchema,
  fields: z.array(customModuleFieldSchema),
})
export type CustomModuleForm = z.infer<typeof customModuleFormSchema>

export const customModuleFormSubmissionSchema = z.strictObject({
  nonce: z.uuid(),
  revision: z.uuid(),
  title: z.string().trim().min(1).max(300),
  fields: z
    .array(
      z.strictObject({
        key: z.string().trim().min(1).max(80),
        value: z.union([
          z.string().max(10000),
          z.number().finite(),
          z.boolean(),
          z.array(z.string().max(120)).max(100),
          z.null(),
        ]),
      })
    )
    .max(100)
    .refine(
      (items) => new Set(items.map(({ key }) => key)).size === items.length,
      'Each property can appear only once.'
    ),
})
export type CustomModuleFormSubmission = z.infer<
  typeof customModuleFormSubmissionSchema
>
export const customModuleFormReceiptSchema = z.strictObject({
  recordId: z.string(),
})
