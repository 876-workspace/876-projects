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
        modules: z
          .array(
            z.strictObject({
              key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
              label: z.string().trim().min(1).max(160),
              description: z.string().trim().max(600).optional(),
            })
          )
          .max(100)
          .optional()
          .describe(
            'Product modules the application declares in a catalog: parts an organization can switch on or buy. Each becomes a Product Area. Pass key, label and, when the catalog has one, description. Omit when the application declares none.'
          ),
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
    .max(DOCS_INIT_MAX_STUBS),
  stubs: z
    .array(z.strictObject({ unitKey: z.string(), created: z.boolean() }))
    .max(DOCS_INIT_MAX_STUBS),
  skipped: z
    .array(z.strictObject({ container: z.string(), reason: z.string() }))
    .max(1000),
  dryRun: z.boolean(),
})
export type DocsInitInput = z.input<typeof docsInitInputSchema>
export type DocsInitResult = z.infer<typeof docsInitResultSchema>
