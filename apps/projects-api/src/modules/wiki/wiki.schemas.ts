import { z } from 'zod'

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'A slug must be lowercase letters, digits, and hyphens.',
  })

export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const pageParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  pageRef: z.string().trim().min(1),
})

export const revisionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  pageRef: z.string().trim().min(1),
  revisionId: z.string().trim().min(1),
})

export const listPagesQuerySchema = z.strictObject({
  issueId: z.string().trim().min(1).optional(),
  implementationRunId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: z.string().trim().min(1).optional(),
  parentPageId: z.string().trim().min(1).nullable().optional(),
})

export const WIKI_PAGE_KINDS = [
  'document',
  'plan',
  'specification',
  'implementation-plan',
  'investigation',
  'architecture',
  'decision-record',
  'runbook',
  'handoff',
  'postmortem',
] as const
export const wikiPageKindSchema = z.enum(WIKI_PAGE_KINDS)

const richContentFields = {
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
}

const concurrencyFields = {
  expectedRevisionId: z.string().trim().min(1).optional(),
}

export const createPageBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300),
    body: z.string().trim().min(1).max(100000).optional(),
    slug: slugSchema.optional(),
    parentPageId: z.string().trim().min(1).nullable().optional(),
    issueId: z.string().trim().min(1).nullable().optional(),
    implementationRunId: z.string().trim().min(1).nullable().optional(),
    implementationPlanStatus: z
      .enum(['draft', 'active', 'superseded', 'completed'])
      .nullable()
      .optional(),
    implementationPlanSourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional(),
    implementationPlanSummary: z.string().max(5000).nullable().optional(),
    kind: wikiPageKindSchema.nullable().optional(),
    authorUserId: z.string().trim().min(1).optional(),
    authorExecutionId: z.string().trim().min(1).optional(),
    ...richContentFields,
  })
  .refine((body) => !(body.authorExecutionId && body.authorUserId), {
    message: 'Choose one revision author.',
  })

export const updatePageBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300).optional(),
    body: z.string().trim().min(1).max(100000).optional(),
    ...richContentFields,
    ...concurrencyFields,
    parentPageId: z.string().trim().min(1).nullable().optional(),
    issueId: z.string().trim().min(1).nullable().optional(),
    implementationRunId: z.string().trim().min(1).nullable().optional(),
    implementationPlanStatus: z
      .enum(['draft', 'active', 'superseded', 'completed'])
      .nullable()
      .optional(),
    implementationPlanSourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional(),
    implementationPlanSummary: z.string().max(5000).nullable().optional(),
    kind: wikiPageKindSchema.nullable().optional(),
    authorUserId: z.string().trim().min(1).optional(),
    authorExecutionId: z.string().trim().min(1).optional(),
  })
  .refine((body) => !(body.authorExecutionId && body.authorUserId), {
    message: 'Choose one revision author.',
  })
  .refine(
    (body) =>
      Object.keys(body).filter((key) => key !== 'expectedRevisionId').length >
      0,
    {
      message: 'At least one field must be provided',
    }
  )

export const restoreRevisionBodySchema = z
  .strictObject({
    revisionId: z.string().trim().min(1),
    authorUserId: z.string().trim().min(1).optional(),
    authorExecutionId: z.string().trim().min(1).optional(),
    ...concurrencyFields,
  })
  .refine((body) => !(body.authorExecutionId && body.authorUserId), {
    message: 'Choose one revision author.',
  })

export type ListPagesQuery = z.infer<typeof listPagesQuerySchema>
export type CreatePageBody = z.infer<typeof createPageBodySchema>
export type UpdatePageBody = z.infer<typeof updatePageBodySchema>
export type RestoreRevisionBody = z.infer<typeof restoreRevisionBodySchema>
