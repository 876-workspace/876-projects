import { z } from 'zod'

export const WORK_SHAPES = [
  'exploration',
  'bug',
  'single-change',
  'feature',
  'multi-issue-work',
] as const
export const workShapeSchema = z.enum(WORK_SHAPES)
export type WorkShape = z.infer<typeof workShapeSchema>

export const workShapeInputSchema = workShapeSchema

export const workIntentSchema = z.strictObject({
  shape: workShapeInputSchema,
  summary: z.string().trim().min(1).max(500),
  projectId: z.string().trim().min(1).optional(),
  milestoneId: z.string().trim().min(1).optional(),
  parentIssueId: z.string().trim().min(1).optional(),
  issueId: z.string().trim().min(1).optional(),
})
export type WorkIntent = z.infer<typeof workIntentSchema>

export const trackingWarningSchema = z.strictObject({
  code: z.string().trim().min(1),
  message: z.string().trim().min(1).max(500),
})
export type TrackingWarning = z.infer<typeof trackingWarningSchema>
