import { z } from 'zod'

import {
  CUSTOM_FIELD_DATA_TYPES,
  CUSTOM_FIELD_RESOURCES,
  type CustomField,
  type CustomFieldOption,
  type CustomFieldRecordValues,
  type DeletedCustomField,
} from './custom-field.js'
import { deletedResourceSchema } from './common.schema.js'

export const customFieldResourceSchema = z.enum(CUSTOM_FIELD_RESOURCES)
export const customFieldDataTypeSchema = z.enum(CUSTOM_FIELD_DATA_TYPES)

export const customFieldValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
])

export const customFieldOptionSchema = z.strictObject({
  object: z.literal('custom-field-option'),
  id: z.string().min(1),
  label: z.string(),
  value: z.string(),
  displayOrder: z.number().int(),
  isActive: z.boolean(),
}) satisfies z.ZodType<CustomFieldOption>

export const customFieldSchema = z.strictObject({
  object: z.literal('custom-field'),
  id: z.string().min(1),
  resource: customFieldResourceSchema,
  key: z.string(),
  label: z.string(),
  dataType: customFieldDataTypeSchema,
  helpText: z.string().nullable(),
  required: z.boolean(),
  isActive: z.boolean(),
  defaultValue: customFieldValueSchema.nullable(),
  showOnPdf: z.boolean(),
  displayOrder: z.number().int(),
  options: z.array(customFieldOptionSchema),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<CustomField>

export const customFieldListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(customFieldSchema),
  hasMore: z.literal(false),
  totalCount: z.number().int(),
  url: z.string(),
})

export const deletedCustomFieldSchema = deletedResourceSchema(
  'custom-field'
) satisfies z.ZodType<DeletedCustomField>

export const customFieldRecordValuesSchema = z.strictObject({
  object: z.literal('custom-field-values'),
  resource: customFieldResourceSchema,
  recordId: z.string().min(1),
  values: z.record(z.string(), customFieldValueSchema),
}) satisfies z.ZodType<CustomFieldRecordValues>

export type CustomFieldList = z.infer<typeof customFieldListSchema>
