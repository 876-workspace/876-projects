import { z } from 'zod'
import { createListSchema } from './list-schema'
import {
  issuePrioritySchema,
  wikiPageSchema,
  wikiRevisionSchema,
} from './types'

export const planKindSchema = z.enum([
  'exploration',
  'project',
  'phase-plan',
  'implementation',
])
export const planStatusSchema = z.enum([
  'draft',
  'active',
  'superseded',
  'completed',
])
export const documentLinkSchema = z.strictObject({
  targetType: z.enum([
    'project',
    'phase',
    'issue',
    'run',
    'software-entity',
    'capture',
  ]),
  targetId: z.string().trim().min(1).max(200),
  relation: z.enum([
    'context',
    'plans',
    'implements',
    'documents',
    'explains',
    'originated-from',
  ]),
})
export const planLinksSchema = z
  .array(documentLinkSchema)
  .max(100)
  .superRefine((links, ctx) => {
    const keys = new Set<string>()
    links.forEach((link, index) => {
      const key = JSON.stringify([
        link.targetType,
        link.targetId,
        link.relation,
      ])
      if (keys.has(key))
        ctx.addIssue({
          code: 'custom',
          message: 'Duplicate document association.',
          path: [index],
        })
      keys.add(key)
    })
  })
const authorFields = {
  authorUserId: z.string().trim().min(1).optional(),
  authorExecutionId: z.string().trim().min(1).optional(),
}
const editableFields = {
  title: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(100000),
  kind: planKindSchema.exclude(['implementation']),
  status: planStatusSchema,
  summary: z.string().max(5000).nullable(),
}
export const planCreateSchema = z
  .strictObject({
    ...editableFields,
    kind: editableFields.kind.default('exploration'),
    status: planStatusSchema.default('draft'),
    summary: editableFields.summary.optional(),
    associations: planLinksSchema.default([]),
    ...authorFields,
  })
  .refine((value) => !(value.authorUserId && value.authorExecutionId), {
    message: 'Choose one revision author.',
  })
export const planUpdateSchema = z
  .strictObject({
    title: editableFields.title.optional(),
    body: editableFields.body.optional(),
    kind: editableFields.kind.optional(),
    status: planStatusSchema.optional(),
    summary: editableFields.summary.optional(),
    ...authorFields,
  })
  .refine((value) => !(value.authorUserId && value.authorExecutionId), {
    message: 'Choose one revision author.',
  })
  .refine(
    (value) =>
      ['title', 'body', 'kind', 'status', 'summary'].some(
        (key) => key in value
      ),
    { message: 'Provide a plan change.' }
  )
export const plansQuerySchema = z.strictObject({
  phaseId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Optional existing Project Phase ID; filter linked plans before pagination.'
    ),
  status: planStatusSchema
    .optional()
    .describe('Optional lifecycle filter; never an execution approval gate.'),
  kind: planKindSchema.optional().describe('Optional Plan kind filter.'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe('Maximum summaries to return, from 1 to 100.'),
  starting_after: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Last page ID from the previous result.'),
})
export const planSummarySchema = z.object({
  object: z.literal('projects.plan'),
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  kind: planKindSchema,
  status: planStatusSchema,
  summary: z.string().nullable(),
  format: z.literal('markdown'),
  webUrl: z.string(),
  updatedAt: z.number().int(),
  currentRevision: z.number().int().nonnegative(),
})
export const planSchema = planSummarySchema.extend({
  page: wikiPageSchema,
  associations: z.array(
    documentLinkSchema.extend({ title: z.string().nullable().optional() })
  ),
  pinnedRuns: z.array(
    z.object({ id: z.string(), planRevisionId: z.string().nullable() })
  ),
})
export const planListSchema = createListSchema(planSummarySchema)
export const planRevisionSchema = wikiRevisionSchema.omit({ body: true })
export const planRevisionListSchema = createListSchema(planRevisionSchema)
export const planningCapabilities = {
  supportedDocumentFormats: ['markdown'],
  supportedBlocks: [
    'heading',
    'paragraph',
    'list',
    'table',
    'code',
    'blockquote',
    'link',
  ],
  interactiveHtml: false,
  maxInteractiveArtifactBytes: 0,
  planUrlsSupported: true,
  richComments: false,
  associationTargets: {
    readable: [
      'project',
      'phase',
      'issue',
      'run',
      'capture',
      'software-entity',
    ],
    writable: ['project', 'phase', 'issue', 'run', 'capture'],
  },
} as const
export type DocumentLink = z.infer<typeof documentLinkSchema>
export type CreatePlanInput = z.input<typeof planCreateSchema>
export type UpdatePlanInput = z.input<typeof planUpdateSchema>
export type PlansQuery = z.infer<typeof plansQuerySchema>
export type Plan = z.infer<typeof planSchema>
export type PlanSummary = z.infer<typeof planSummarySchema>
export const planWorkSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create-issues'),
    items: z
      .array(
        z.strictObject({
          title: z.string().trim().min(1).max(300),
          typeKey: z.string().trim().min(1).optional(),
          description: z.string().trim().nullable().optional(),
          priority: issuePrioritySchema.optional(),
        })
      )
      .min(1)
      .max(20),
    phaseId: z.string().trim().min(1).nullable().optional(),
    parentIssueId: z.string().trim().min(1).nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('create-phase'),
    key: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    ownerUserId: z.string().trim().min(1).nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('implementation-plan'),
    issueId: z.string().trim().min(1),
  }),
])
export type PlanWorkInput = z.infer<typeof planWorkSchema>

export function planWebUrl(
  projectId: string,
  pageId: string,
  origin = 'https://876-projects.vercel.app'
) {
  return `${origin.replace(/\/$/, '')}/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(pageId)}`
}
