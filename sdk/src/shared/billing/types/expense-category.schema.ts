import { z } from 'zod'

import { listSchema } from './common.schema.js'

export const ExpenseCategorySchema = z.strictObject({
  object: z.literal('expense-category'),
  id: z.string().min(1),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(['active', 'inactive']),
})

export const ExpenseCategoryListSchema = listSchema(ExpenseCategorySchema)
