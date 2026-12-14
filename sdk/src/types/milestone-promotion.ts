import { z } from 'zod'

const ref = z.string().trim().min(1).max(128)
export const promotionPlanInputSchema = z
  .strictObject({
    snapshot: z.string().regex(/^[0-9a-f]{64}$/),
    name: z.string().trim().min(1).max(120),
    key: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .regex(/^[A-Z0-9]{2,10}$/),
    description: z.string().trim().max(280).nullable(),
    startDate: z.number().int().nullable(),
    targetDate: z.number().int().nullable(),
    selectedIssueIds: z
      .array(ref)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length),
    initiativeIds: z
      .array(ref)
      .max(30)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .refine(
    (data) =>
      data.startDate === null ||
      data.targetDate === null ||
      data.targetDate >= data.startDate,
    {
      path: ['targetDate'],
      message: 'Target date cannot be before the start date.',
    }
  )

const identity = z.strictObject({ id: ref, key: z.string(), name: z.string() })
export const promotionReceiptSchema = z.strictObject({
  sourceGoal: identity,
  sourceProject: identity,
  project: identity,
  issues: z.array(
    z.strictObject({
      id: ref,
      originalIdentifier: z.string(),
      currentIdentifier: z.string().nullable(),
      status: z.enum(['pending', 'moved', 'blocked']),
      note: z.string().nullable(),
    })
  ),
})
export const promotionLinkSchema = z.strictObject({
  receipt: promotionReceiptSchema.nullable(),
})
export const promotionPreviewSchema = z.strictObject({
  snapshot: z.string(),
  sourceGoal: identity,
  sourceProject: identity,
  team: z.strictObject({ id: ref, name: z.string() }).nullable(),
  visibility: z.enum(['private', 'organization']),
  description: z.string().nullable(),
  startDate: z.number().int().nullable(),
  targetDate: z.number().int().nullable(),
  initiatives: z.array(z.strictObject({ id: ref, name: z.string() })),
  issues: z.array(
    z.strictObject({
      id: ref,
      identifier: z.string(),
      title: z.string(),
      status: z.string(),
      related: z.boolean(),
      hasChildren: z.boolean(),
      reason: z.string().nullable(),
    })
  ),
  hasMore: z.boolean(),
  receipt: promotionReceiptSchema.nullable(),
})
export type PromotionPreview = z.infer<typeof promotionPreviewSchema>
export type PromotionReceipt = z.infer<typeof promotionReceiptSchema>
export type PromotionPlanInput = z.infer<typeof promotionPlanInputSchema>
