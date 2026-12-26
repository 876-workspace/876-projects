import { z } from 'zod'
import { runTaskSchema } from '../types.js'

export const REVIEW_VERDICTS = [
  'accepted',
  'changes_requested',
  'blocked',
  'inconclusive',
] as const
export const reviewVerdictSchema = z.enum(REVIEW_VERDICTS)
export type ReviewVerdict = z.infer<typeof reviewVerdictSchema>

export const FINDING_SEVERITIES = [
  'critical',
  'major',
  'minor',
  'suggestion',
] as const
export const findingSeveritySchema = z.enum(FINDING_SEVERITIES)
export type FindingSeverity = z.infer<typeof findingSeveritySchema>

export const FINDING_CATEGORIES = [
  'incorrect-implementation',
  'missing-requirement',
  'missing-test',
  'regression',
  'security',
  'contract-violation',
  'scope-violation',
  'missing-docs',
  'wrong-assumption',
  'environment',
  'maintainability',
] as const
export const findingCategorySchema = z.enum(FINDING_CATEGORIES)
export type FindingCategory = z.infer<typeof findingCategorySchema>

export const FINDING_CAUSES = [
  'implementation',
  'brief_ambiguity',
  'environment',
  'preexisting',
  'review_error',
  'unknown',
] as const
export const findingCauseSchema = z.enum(FINDING_CAUSES)
export type FindingCause = z.infer<typeof findingCauseSchema>

export const FINDING_ATTRIBUTIONS = [
  'confirmed',
  'probable',
  'unknown',
] as const
export const findingAttributionSchema = z.enum(FINDING_ATTRIBUTIONS)
export type FindingAttribution = z.infer<typeof findingAttributionSchema>

export const FINDING_STATUSES = [
  'open',
  'addressed',
  'verified',
  'dismissed',
] as const
export const findingStatusSchema = z.enum(FINDING_STATUSES)
export type FindingStatus = z.infer<typeof findingStatusSchema>

export const REVIEW_PROVENANCES = ['manual', 'machine', 'imported'] as const
export const reviewProvenanceSchema = z.enum(REVIEW_PROVENANCES)
export type ReviewProvenance = z.infer<typeof reviewProvenanceSchema>

export const FINDING_DISMISS_REASONS = [
  'review_error',
  'out_of_scope',
  'accepted_risk',
  'duplicate',
] as const
export const findingDismissReasonSchema = z.enum(FINDING_DISMISS_REASONS)
export type FindingDismissReason = z.infer<typeof findingDismissReasonSchema>

export const FINDING_REMEDIATION_OUTCOMES = [
  'attempted',
  'addressed',
  'verified',
  'unsuccessful',
  'not_applicable',
] as const
export const findingRemediationOutcomeSchema = z.enum(
  FINDING_REMEDIATION_OUTCOMES
)
export type FindingRemediationOutcome = z.infer<
  typeof findingRemediationOutcomeSchema
>

export const fileEvidenceSchema = z.object({
  kind: z.literal('file'),
  path: z.string(),
  startLine: z.number().int().positive().optional(),
  endLine: z.number().int().positive().optional(),
  revision: z.string().optional(),
})
export type FileEvidence = z.infer<typeof fileEvidenceSchema>

export const revisionEvidenceSchema = z.object({
  kind: z.literal('revision'),
  sha: z.string(),
})
export type RevisionEvidence = z.infer<typeof revisionEvidenceSchema>

export const diffEvidenceSchema = z.object({
  kind: z.literal('diff'),
  baseRevision: z.string().optional(),
  headRevision: z.string().optional(),
  path: z.string().optional(),
})
export type DiffEvidence = z.infer<typeof diffEvidenceSchema>

export const verificationEvidenceSchema = z.object({
  kind: z.literal('verification'),
  id: z.string(),
})
export type VerificationEvidence = z.infer<typeof verificationEvidenceSchema>

export const criterionEvidenceSchema = z.object({
  kind: z.literal('criterion'),
  text: z.string(),
})
export type CriterionEvidence = z.infer<typeof criterionEvidenceSchema>

export const decisionEvidenceSchema = z.object({
  kind: z.literal('decision'),
  id: z.string(),
})
export type DecisionEvidence = z.infer<typeof decisionEvidenceSchema>

export const noteEvidenceSchema = z.object({
  kind: z.literal('note'),
  text: z.string(),
})
export type NoteEvidence = z.infer<typeof noteEvidenceSchema>

export const findingEvidenceSchema = z.discriminatedUnion('kind', [
  fileEvidenceSchema,
  revisionEvidenceSchema,
  diffEvidenceSchema,
  verificationEvidenceSchema,
  criterionEvidenceSchema,
  decisionEvidenceSchema,
  noteEvidenceSchema,
])
export type FindingEvidence = z.infer<typeof findingEvidenceSchema>

export const executionReviewSubmitFindingSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  category: findingCategorySchema,
  severity: findingSeveritySchema,
  cause: findingCauseSchema.default('unknown'),
  attribution: findingAttributionSchema.default('unknown'),
  evidence: z.array(findingEvidenceSchema).default([]),
  requirement: z.string().optional(),
})
export type ExecutionReviewSubmitFinding = z.infer<
  typeof executionReviewSubmitFindingSchema
>

export const executionReviewSubmitSchema = z.object({
  execution: z.string().min(1),
  verdict: reviewVerdictSchema,
  summary: z.string().default(''),
  reviewedRevision: z.string().nullable().optional(),
  criteria: z.array(z.string()).default([]),
  verificationIds: z.array(z.string()).default([]),
  sourceRef: z.string().nullable().optional(),
  findings: z.array(executionReviewSubmitFindingSchema).default([]),
})
export type ExecutionReviewSubmitInput = z.infer<
  typeof executionReviewSubmitSchema
>

export const executionReviewSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  executionId: z.string(),
  sourceReportId: z.string().nullable().default(null),
  reviewerUserId: z.string().nullable().default(null),
  reviewerExecutionId: z.string().nullable().default(null),
  verdict: reviewVerdictSchema,
  summaryMarkdown: z.string().default(''),
  reviewedRevision: z.string().nullable().default(null),
  reviewedCriteria: z.array(z.string()).default([]),
  verificationIds: z.array(z.string()).default([]),
  briefContentHash: z.string().nullable().default(null),
  provenance: reviewProvenanceSchema.default('manual'),
  sourceRef: z.string().nullable().default(null),
  createdAt: z.number().int(),
})
export type ExecutionReview = z.infer<typeof executionReviewSchema>

export const findingRemediationSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  findingId: z.string(),
  correctionTaskId: z.string().nullable().default(null),
  executionId: z.string().nullable().default(null),
  verificationId: z.string().nullable().default(null),
  outcome: findingRemediationOutcomeSchema,
  noteMarkdown: z.string().nullable().default(null),
  createdAt: z.number().int(),
})
export type FindingRemediation = z.infer<typeof findingRemediationSchema>

export const reviewFindingSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  reviewId: z.string(),
  executionId: z.string(),
  briefId: z.string().nullable().default(null),
  position: z.number().int().nonnegative(),
  label: z.string(),
  title: z.string(),
  descriptionMarkdown: z.string().default(''),
  category: findingCategorySchema,
  severity: findingSeveritySchema,
  status: findingStatusSchema.default('open'),
  cause: findingCauseSchema.default('unknown'),
  attribution: findingAttributionSchema.default('unknown'),
  evidence: z.array(findingEvidenceSchema).default([]),
  criterionId: z.string().nullable().default(null),
  provenance: reviewProvenanceSchema.default('manual'),
  escaped: z.boolean().default(false),
  linkedIssueId: z.string().nullable().default(null),
  dismissReason: findingDismissReasonSchema.nullable().default(null),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  requirement: z.string().optional(),
  remediations: z.array(findingRemediationSchema).default([]),
})
export type ReviewFinding = z.infer<typeof reviewFindingSchema>

export const executionReviewSubmitResultSchema = z.object({
  review: executionReviewSchema,
  findings: z.array(reviewFindingSchema),
})
export type ExecutionReviewSubmitResult = z.infer<
  typeof executionReviewSubmitResultSchema
>

export const createCorrectionSchema = z.object({
  issueId: z.string().min(1).optional(),
  planId: z.string().nullable().optional(),
  title: z.string().min(1),
  description: z.string().default(''),
  findingIds: z.array(z.string().min(1)).min(1),
  assignedExecutionId: z.string().nullable().optional(),
})
export type CreateCorrectionInput = z.input<typeof createCorrectionSchema>

export const createCorrectionResultSchema = z.object({
  task: runTaskSchema,
  remediations: z.array(findingRemediationSchema),
})
export type CreateCorrectionResult = z.infer<
  typeof createCorrectionResultSchema
>

export const updateFindingSchema = z.object({
  status: findingStatusSchema,
  note: z.string().nullable().optional(),
  executionId: z.string().nullable().optional(),
  verificationId: z.string().nullable().optional(),
  correctionTaskId: z.string().nullable().optional(),
  dismissReason: findingDismissReasonSchema.nullable().optional(),
})
export type UpdateFindingInput = z.input<typeof updateFindingSchema>

export const bindExecutionToCorrectionSchema = z.object({
  executionId: z.string().min(1),
  correctionTaskId: z.string().min(1),
})
export type BindExecutionToCorrectionInput = z.input<
  typeof bindExecutionToCorrectionSchema
>

export const bindExecutionToCorrectionResultSchema = z.object({
  executionId: z.string(),
  correctionTaskId: z.string(),
  remediations: z.array(findingRemediationSchema),
})
export type BindExecutionToCorrectionResult = z.infer<
  typeof bindExecutionToCorrectionResultSchema
>

export const REPORT_WORK_KINDS = [
  'implementation',
  'corrective',
  'review',
] as const
export const reportWorkKindSchema = z.enum(REPORT_WORK_KINDS)
export type ReportWorkKind = z.infer<typeof reportWorkKindSchema>

export const reportWorkClassificationSchema = z.object({
  work: reportWorkKindSchema,
  executionId: z.string(),
  role: z.string(),
  model: z.object({
    modelKey: z.string().nullable(),
    harnessKey: z.string().nullable(),
    reasoningEffort: z.string().nullable(),
  }),
  correctionTaskId: z.string().nullable(),
  findingIds: z.array(z.string()),
  sourceExecutionIds: z.array(z.string()),
  briefId: z.string().nullable(),
})
export type ReportWorkClassification = z.infer<
  typeof reportWorkClassificationSchema
>

export const QUALITY_ROLES = ['originating', 'correcting'] as const
export const qualityRoleSchema = z.enum(QUALITY_ROLES)
export type QualityRole = z.infer<typeof qualityRoleSchema>

export const modelQualityQuerySchema = z.object({
  since: z.string().optional(),
  until: z.string().optional(),
  project: z.string().optional(),
  briefSize: z.string().optional(),
  briefKind: z.string().optional(),
  harness: z.string().optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  guidance: z.string().min(1).optional(),
  role: qualityRoleSchema.default('originating'),
})
export type ModelQualityQuery = z.input<typeof modelQualityQuerySchema>

const qualityUsageSideSchema = z
  .object({
    measured: z.boolean(),
    inputTokens: z.number().nullable(),
    outputTokens: z.number().nullable(),
    /** What the tokens cost at public API prices, as a decimal text. */
    apiValue: z.string().nullable(),
    currency: z.string().nullable(),
  })
  .nullable()

export const modelQualityGroupSchema = z.object({
  modelKey: z.string().nullable(),
  modelFamily: z.string().nullable(),
  harnessKey: z.string().nullable(),
  effort: z.string().nullable(),
  sampleSize: z.number().int(),
  executions: z.number().int(),
  reviewed: z.number().int(),
  unreviewed: z.number().int(),
  reviewCoverage: z.number().nullable(),
  reviewers: z.object({ human: z.number().int(), agent: z.number().int() }),
  firstPassAccepted: z.number().int(),
  firstPassReviewed: z.number().int(),
  firstPassRate: z.number().nullable(),
  findings: z.number().int(),
  findingsPerReviewed: z.number().nullable(),
  escapedFindings: z.number().int(),
  acceptedExecutions: z.number().int(),
  escapeRate: z.number().nullable(),
  byGuidanceRevision: z
    .record(
      z.string(),
      z.object({
        executions: z.number().int(),
        reviewed: z.number().int(),
        firstPassRate: z.number().nullable(),
        findings: z.number().int(),
      })
    )
    .optional(),
  findingsBySeverity: z.record(z.string(), z.number().int()),
  findingsByCategory: z.record(z.string(), z.number().int()),
  excludedFindings: z.object({
    brief_ambiguity: z.number().int(),
    environment: z.number().int(),
    preexisting: z.number().int(),
    review_error: z.number().int(),
    unknown: z.number().int(),
  }),
  reworkExecutions: z.number().int(),
  repairAttempts: z.number().int(),
  repairVerified: z.number().int(),
  repairRate: z.number().nullable(),
  byWork: z.object({
    implementation: z.number().int(),
    corrective: z.number().int(),
    review: z.number().int(),
  }),
  usage: z.object({
    firstAttempt: qualityUsageSideSchema,
    corrections: qualityUsageSideSchema,
  }),
})
export type ModelQualityGroup = z.infer<typeof modelQualityGroupSchema>

export const modelQualitySchema = z.object({
  role: qualityRoleSchema,
  groups: z.array(modelQualityGroupSchema),
  notes: z.array(z.string()),
})
export type ModelQuality = z.infer<typeof modelQualitySchema>

export const unreviewedQuerySchema = z.object({
  project: z.string().optional(),
  since: z.string().optional(),
  role: z.string().optional(),
})
export type UnreviewedQuery = z.input<typeof unreviewedQuerySchema>

export const unreviewedExecutionSchema = z.object({
  executionId: z.string(),
  briefId: z.string().nullable(),
  role: z.string(),
  modelKey: z.string().nullable(),
  harnessKey: z.string().nullable(),
  effort: z.string().nullable(),
  createdAt: z.number(),
})
export const unreviewedSchema = z.object({
  items: z.array(unreviewedExecutionSchema),
})
export type UnreviewedExecutions = z.infer<typeof unreviewedSchema>

export const findingPatternsQuerySchema = z.object({
  since: z.string().optional(),
  minCount: z.coerce.number().int().min(1).optional(),
  minBriefs: z.coerce.number().int().min(1).optional(),
})
export type FindingPatternsQuery = {
  since?: string
  minCount?: number
  minBriefs?: number
}

export const findingPatternSchema = z.object({
  category: z.string(),
  modelFamily: z.string(),
  count: z.number().int(),
  briefs: z.number().int(),
  findingIds: z.array(z.string()),
  firstSeen: z.number(),
  lastSeen: z.number(),
  suggestion: z.string().nullable(),
})
export const findingPatternsSchema = z.object({
  patterns: z.array(findingPatternSchema),
})
export type FindingPatterns = z.infer<typeof findingPatternsSchema>

export const machineScanResultSchema = z.object({
  created: z.number().int().min(0),
  skipped: z.number().int().min(0),
  reviewId: z.string().nullable(),
})
export type MachineScanResult = z.infer<typeof machineScanResultSchema>

export const escapedDefectRecordSchema = z.object({
  issueId: z.string().min(1),
  executionId: z.string().min(1).optional(),
  title: z.string().min(1),
  description: z.string().min(1),
  category: findingCategorySchema.optional(),
  severity: findingSeveritySchema.optional(),
  introducedInReleaseId: z.string().min(1).nullable().optional(),
})
export type EscapedDefectRecordInput = z.infer<typeof escapedDefectRecordSchema>
