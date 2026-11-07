import { z } from 'zod'
import { docsProjectProfileSchema } from './docs-units.js'
import { softwareEntityKindSchema, softwareProfileSchema } from './software.js'

const nameList = z.array(z.string().trim().min(1).max(200)).max(300)

export const DOCS_INIT_MAX_STUBS = 500

export const docsInitInputSchema = z.strictObject({
  profile: docsProjectProfileSchema,
  names: z
    .array(
      z.strictObject({
        container: z.string().min(1).max(1024),
        manifest: z.string().min(1).max(1024).optional(),
        models: nameList.optional(),
        routes: nameList.optional(),
      })
    )
    .max(200)
    .optional(),
  repositoryId: z.string().min(1).max(200).nullable().optional(),
  dryRun: z.boolean().optional(),
})
export const docsInitResultSchema = z.strictObject({
  entities: z
    .array(
      z.strictObject({
        container: z.string(),
        entityKey: z.string(),
        kind: softwareEntityKindSchema,
        profile: softwareProfileSchema,
        created: z.boolean(),
      })
    )
    .max(200),
  stubs: z
    .array(z.strictObject({ unitKey: z.string(), created: z.boolean() }))
    .max(DOCS_INIT_MAX_STUBS),
  skipped: z
    .array(z.strictObject({ container: z.string(), reason: z.string() }))
    .max(200),
  dryRun: z.boolean(),
})
export type DocsInitInput = z.input<typeof docsInitInputSchema>
export type DocsInitResult = z.infer<typeof docsInitResultSchema>
