import { z } from 'zod'

export const customRecordSortSchema = z.enum([
  'newest',
  'oldest',
  'updated',
  'title',
])
export type CustomRecordSort = z.infer<typeof customRecordSortSchema>
