import { z } from 'zod'

export const issueRelationTypeSchema = z.enum(['relates-to', 'duplicates'])
export type IssueRelationType = z.infer<typeof issueRelationTypeSchema>

export const issueDependencyTypeSchema = z.enum([
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
])
export type IssueDependencyType = z.infer<typeof issueDependencyTypeSchema>

export const issueDependencySatisfiedWhenSchema = z.enum([
  'completed',
  'merged',
  'deployed',
  'accepted',
])
export type IssueDependencySatisfiedWhen = z.infer<
  typeof issueDependencySatisfiedWhenSchema
>

export const issueLinkParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

export const issueLinkIdParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
  id: z.string().trim().min(1),
})

export const createIssueRelationBodySchema = z.strictObject({
  targetIssueId: z.string().trim().min(1),
  type: issueRelationTypeSchema,
  actorUserId: z.string().trim().min(1).nullable().optional(),
})

export const createIssueDependencyBodySchema = z.strictObject({
  predecessorIssueId: z.string().trim().min(1),
  successorIssueId: z.string().trim().min(1),
  type: issueDependencyTypeSchema.optional(),
  lagMinutes: z.number().int().optional(),
  satisfiedWhen: issueDependencySatisfiedWhenSchema.optional(),
  actorUserId: z.string().trim().min(1).nullable().optional(),
})

export const updateIssueDependencyBodySchema = z
  .strictObject({
    type: issueDependencyTypeSchema.optional(),
    lagMinutes: z.number().int().optional(),
    satisfiedWhen: issueDependencySatisfiedWhenSchema.optional(),
  })
  .refine(
    (data) =>
      data.type !== undefined ||
      data.lagMinutes !== undefined ||
      data.satisfiedWhen !== undefined,
    { message: 'At least one dependency field must be provided.' }
  )

export const scheduleSuggestionBodySchema = z.strictObject({})

export const markDuplicateBodySchema = z.strictObject({
  canonicalIssueRef: z.string().trim().min(1),
  expectedRevision: z.number().int().min(0).optional(),
  actorUserId: z.string().trim().min(1).nullable().optional(),
})

export type MarkDuplicateBody = z.infer<typeof markDuplicateBodySchema>
export type CreateIssueRelationBody = z.infer<
  typeof createIssueRelationBodySchema
>
export type CreateIssueDependencyBody = z.infer<
  typeof createIssueDependencyBodySchema
>
export type UpdateIssueDependencyBody = z.infer<
  typeof updateIssueDependencyBodySchema
>
