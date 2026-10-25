import { z } from 'zod'
import { DOCS_PROJECT_TYPES, DOCS_UNIT_KINDS } from '../docs-templates.js'
export const docsProjectProfileSchema = z.strictObject({
  containers: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        name: z.string().min(1).max(300),
        type: z.enum(DOCS_PROJECT_TYPES),
        prototype: z.boolean(),
        signals: z.array(z.string().max(300)).max(30),
      })
    )
    .max(200),
  classifiedAt: z.iso.datetime(),
  detectorVersion: z.string().min(1).max(100),
})
export const docsUnitSourceSchema = z.strictObject({
  path: z.string().min(1).max(1024),
  symbol: z.string().max(300).optional(),
  hash: z.string().max(200).optional(),
})
export const docsUnitInputSchema = z
  .strictObject({
    unitKey: z.string().min(1).max(1200),
    kind: z.enum(DOCS_UNIT_KINDS),
    title: z.string().trim().min(1).max(300),
    summary: z.string().trim().min(1).max(160),
    fields: z.record(z.string(), z.unknown()),
    sections: z
      .array(
        z.strictObject({
          heading: z.string().trim().min(1).max(300),
          markdown: z.string().max(50000),
        })
      )
      .min(1)
      .max(30),
    sources: z.array(docsUnitSourceSchema).min(1).max(100),
    confidence: z.enum(['observed', 'inferred']),
  })
  .refine(
    (u) => u.unitKey.startsWith(`${u.kind}:`) && /^.+:.+\/.+$/.test(u.unitKey),
    'Unit key must be kind:container/name'
  )
export const docsCheckUnitsInputSchema = z.strictObject({
  paths: z
    .array(docsUnitSourceSchema.pick({ path: true, hash: true }))
    .max(200),
  profile: docsProjectProfileSchema.optional(),
})
export const docsWriteUnitsInputSchema = z
  .strictObject({
    batchId: z.string().min(1).max(200),
    units: z.array(docsUnitInputSchema).min(1).max(8),
  })
  .refine(
    (b) => new Set(b.units.map((u) => u.unitKey)).size === b.units.length,
    'Duplicate unit keys'
  )
export const docsUnitStatusSchema = z.enum([
  'stub',
  'draft',
  'verified',
  'stale',
])
export const docsCheckUnitsResultSchema = z.object({
  profile: docsProjectProfileSchema.nullable(),
  repoWrites: z.boolean(),
  covered: z.array(
    z.object({
      path: z.string(),
      units: z.array(
        z.object({
          unitKey: z.string(),
          kind: z.enum(DOCS_UNIT_KINDS),
          title: z.string(),
          status: docsUnitStatusSchema,
          stale: z.boolean(),
        })
      ),
    })
  ),
  missing: z.array(
    z.object({
      path: z.string(),
      suggestedUnitKey: z.string(),
      kind: z.enum(DOCS_UNIT_KINDS),
    })
  ),
  templates: z.partialRecord(z.enum(DOCS_UNIT_KINDS), z.string()),
})
export const docsWriteUnitsResultSchema = z.object({
  published: z.array(
    z.object({
      unitKey: z.string(),
      pageId: z.string(),
      status: docsUnitStatusSchema,
    })
  ),
  replayed: z.boolean(),
})
export type DocsCheckUnitsInput = z.input<typeof docsCheckUnitsInputSchema>
export type DocsWriteUnitsInput = z.input<typeof docsWriteUnitsInputSchema>
