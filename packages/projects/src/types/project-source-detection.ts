import { z } from 'zod'
import { projectSourceSchema } from './docs-progressive'
import { softwareDetectionResultSchema } from './software-detection'

export const projectSourceDetectionSchema = z.strictObject({
  source: projectSourceSchema,
  detection: softwareDetectionResultSchema,
})
export const projectSourceDetectionListSchema = z
  .array(projectSourceDetectionSchema)
  .max(50)
