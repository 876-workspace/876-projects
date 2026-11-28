import { z } from 'zod'

import { approvalDecisionSchema } from './approvals.schemas.js'
import { SCOPE_CHANGE_KINDS } from './baselines.schemas.js'
import { deliverableStatusSchema } from './deliverables.schemas.js'
import {
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
} from './requests.schemas.js'

export const AI_TRIAGE_CONFIDENCES = ['low', 'medium', 'high'] as const

export type AiTriageConfidence = (typeof AI_TRIAGE_CONFIDENCES)[number]

/**
 * Strict AI output contract matching `plans/client-delivery/guidance/triage.md`
 * and D08. Rejects any decision, disposition, approval, or monetary fields.
 */
export const aiTriageAssessmentSchema = z.strictObject({
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS),
  recommendedDisposition: z.enum(CLIENT_REQUEST_DISPOSITIONS),
  reasoning: z.string().trim().min(1).max(4000),
  matchedRequirementIds: z
    .array(z.string().trim().min(1).max(200))
    .max(200),
  openQuestions: z.array(z.string().trim().min(1).max(1000)).max(200),
  confidence: z.enum(AI_TRIAGE_CONFIDENCES),
})

export type AiTriageAssessment = z.infer<typeof aiTriageAssessmentSchema>

export const aiScopeChangeItemSchema = z
  .strictObject({
    kind: z.enum(SCOPE_CHANGE_KINDS),
    requirementId: z.string().trim().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(500).optional(),
    acceptance: z.array(z.string().trim().min(1).max(2000)).max(200),
  })
  .refine(
    (item) => item.requirementId !== undefined || item.title !== undefined,
    { message: 'Each scope change entry must include requirementId or title.' }
  )

export type AiScopeChangeItem = z.infer<typeof aiScopeChangeItemSchema>

export const aiEffortEstimateSchema = z
  .strictObject({
    low: z.number().finite().nonnegative(),
    high: z.number().finite().nonnegative(),
    unit: z.literal('hours'),
    assumptions: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((estimate) => estimate.high >= estimate.low, {
    message: 'effortEstimate.high must be greater than or equal to low.',
    path: ['high'],
  })

export type AiEffortEstimate = z.infer<typeof aiEffortEstimateSchema>

/**
 * Strict AI output contract matching `plans/client-delivery/guidance/estimator.md`
 * and D08. Strict objects reject any money, pricing, quote, or approval keys.
 */
export const aiChangeOrderImpactDraftSchema = z.strictObject({
  scopeChanges: z.array(aiScopeChangeItemSchema).max(500),
  scheduleImpact: z.string().trim().min(1).max(2000),
  effortEstimate: aiEffortEstimateSchema.nullable(),
  risks: z.array(z.string().trim().min(1).max(1000)).max(200),
  dependenciesOnClient: z.array(z.string().trim().min(1).max(1000)).max(200),
  openQuestions: z.array(z.string().trim().min(1).max(1000)).max(200),
})

export type AiChangeOrderImpactDraft = z.infer<
  typeof aiChangeOrderImpactDraftSchema
>

/**
 * Request payload for `POST /requests/:requestId/triage`.
 * When `assessment` is omitted, the configured `CustomersAiRunner` is invoked.
 * When an external AI/MCP caller provides `assessment`, it is validated strictly
 * and stored ONLY in `ClientRequest.aiAssessment` (never `disposition`).
 */
export const runTriageSchema = z.strictObject({
  assessment: aiTriageAssessmentSchema.optional(),
})

export type RunTriageInput = z.infer<typeof runTriageSchema>

/**
 * Request payload for `POST /change-orders/:changeOrderId/estimate`.
 * When `draft` is omitted, the configured `CustomersAiRunner` is invoked.
 * When an external AI/MCP caller provides `draft`, it is validated strictly
 * and stored ONLY in `ChangeOrder.impact` (never money, `quoteId`, or `approved`).
 */
export const runEstimateSchema = z.strictObject({
  draft: aiChangeOrderImpactDraftSchema.optional(),
})

export type RunEstimateInput = z.infer<typeof runEstimateSchema>

export const triageAgreementSummaryItemSchema = z.strictObject({
  id: z.string().trim().min(1),
  number: z.number().int().nonnegative(),
  type: z.string().trim().min(1),
  title: z.string(),
  status: z.string().trim().min(1),
  effectiveAt: z.number().int().nonnegative().nullable(),
  expiresAt: z.number().int().nonnegative().nullable(),
})

export type TriageAgreementSummaryItem = z.infer<
  typeof triageAgreementSummaryItemSchema
>

export const triageAgreementSummarySchema = z.strictObject({
  engagementId: z.string().trim().min(1),
  engagementNumber: z.number().int().nonnegative(),
  engagementKey: z.string().trim().min(1),
  engagementName: z.string(),
  engagementType: z.string(),
  engagementStatus: z.string(),
  coverageNotes: z.string().nullable(),
  agreements: z.array(triageAgreementSummaryItemSchema),
})

export type TriageAgreementSummary = z.infer<
  typeof triageAgreementSummarySchema
>

export const triageWarrantyWindowSchema = z.strictObject({
  completedAt: z.number().int().nonnegative().nullable(),
  warrantyEndsAt: z.number().int().nonnegative().nullable(),
  withinWarranty: z.boolean().nullable(),
  evaluatedAt: z.number().int().nonnegative(),
  coverageNotes: z.string().nullable(),
})

export type TriageWarrantyWindow = z.infer<typeof triageWarrantyWindowSchema>

export const triageMatchedRequirementSchema = z.strictObject({
  issueId: z.string().trim().min(1),
  title: z.string(),
  acceptance: z.array(z.string()),
})

export type TriageMatchedRequirement = z.infer<
  typeof triageMatchedRequirementSchema
>

export const triageAcceptedDeliverableSchema = z.strictObject({
  id: z.string().trim().min(1),
  name: z.string(),
  status: deliverableStatusSchema,
  projectId: z.string().trim().min(1),
  goalId: z.string().nullable(),
  releaseId: z.string().nullable(),
  acceptanceApprovalId: z.string().nullable(),
  acceptanceDecision: approvalDecisionSchema.nullable(),
  acceptanceExceptions: z.string().nullable(),
  baselineCriteriaMet: z.boolean(),
  matchedRequirements: z.array(triageMatchedRequirementSchema),
})

export type TriageAcceptedDeliverable = z.infer<
  typeof triageAcceptedDeliverableSchema
>

export const triageDeliverableStatusEntrySchema = z.strictObject({
  id: z.string().trim().min(1),
  name: z.string(),
  status: deliverableStatusSchema,
  projectId: z.string().trim().min(1),
  goalId: z.string().nullable(),
  releaseId: z.string().nullable(),
  acceptanceApprovalId: z.string().nullable(),
  acceptanceDecision: approvalDecisionSchema.nullable(),
})

export type TriageDeliverableStatusEntry = z.infer<
  typeof triageDeliverableStatusEntrySchema
>

export const triageDeliverablesSummarySchema = z.strictObject({
  total: z.number().int().nonnegative(),
  accepted: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  deliverables: z.array(triageDeliverableStatusEntrySchema),
})

export type TriageDeliverablesSummary = z.infer<
  typeof triageDeliverablesSummarySchema
>
