import { z } from 'zod'
import { docsPageDetailSchema } from './docs'
import { softwareEntitySchema } from './software'

export const docsAreaInputSchema = z.strictObject({
  topic: z.string().trim().min(1).max(300),
  scopeHints: z.array(z.string().trim().min(1).max(1024)).max(20).default([]),
})
export type DocsAreaInput = z.infer<typeof docsAreaInputSchema>
export const docsAreaContextSchema = z.object({
  object: z.literal('projects.docs-area-context'),
  topic: z.string(),
  entities: z.array(softwareEntitySchema).max(50),
  pages: z.array(docsPageDetailSchema).max(8),
  warnings: z.array(z.string()),
})
export type DocsAreaContext = z.infer<typeof docsAreaContextSchema>
