import { z } from 'zod'

/** Sensitivity of the data a Brief touches, lowest to highest. */
export const DATA_LEVELS = [
  'public',
  'internal',
  'confidential',
  'restricted',
] as const
export const dataLevelSchema = z.enum(DATA_LEVELS)
export type DataLevel = z.infer<typeof dataLevelSchema>

const textList = (max: number) =>
  z.array(z.string().trim().min(1).max(200)).min(1).max(max)

export const executionRuleMatchSchema = z.strictObject({
  /** Path globs. The rule applies when any of the work's paths falls under one. */
  paths: textList(100).optional(),
  dataLevels: z.array(dataLevelSchema).min(1).max(4).optional(),
  labels: textList(50).optional(),
  issueTypes: textList(50).optional(),
})
export type ExecutionRuleMatch = z.infer<typeof executionRuleMatchSchema>

export const executionRuleRequireSchema = z.strictObject({
  providers: z
    .strictObject({
      allow: textList(100).optional(),
      deny: textList(100).optional(),
    })
    .optional(),
  dataTreatment: z
    .strictObject({
      noTrainingOnInputs: z.boolean().optional(),
      zeroRetention: z.boolean().optional(),
    })
    .optional(),
  harnessFamilies: textList(50).optional(),
  reviewer: z
    .strictObject({
      modelFamilies: textList(50),
      independent: z.literal(true),
    })
    .optional(),
})
export type ExecutionRuleRequire = z.infer<typeof executionRuleRequireSchema>

/**
 * One project execution rule. Rules are evaluated in order and every matching
 * rule applies, so the strictest matching requirement wins.
 */
export const executionRuleSchema = z.strictObject({
  match: executionRuleMatchSchema.default({}),
  require: executionRuleRequireSchema,
  reason: z.string().trim().min(1).max(500),
})
export type ExecutionRule = z.infer<typeof executionRuleSchema>

export const executionRulesSchema = z.array(executionRuleSchema).max(100)
export type ExecutionRules = z.infer<typeof executionRulesSchema>

/** One worker route a caller asks about before launching it. */
export const executionPolicyCandidateSchema = z.strictObject({
  key: z.string().trim().min(1).max(200),
  harness: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(200).nullable().optional(),
  accountRef: z.string().trim().min(1).max(200).nullable().optional(),
})
export type ExecutionPolicyCandidate = z.infer<
  typeof executionPolicyCandidateSchema
>

export const EXECUTION_POLICY_REQUIREMENTS = [
  'provider-denied',
  'provider-not-allowed',
  'harness-family',
  'training-on-inputs',
  'training-unknown',
  'zero-retention',
  'zero-retention-unknown',
] as const
export const executionPolicyRequirementSchema = z.enum(
  EXECUTION_POLICY_REQUIREMENTS
)
export type ExecutionPolicyRequirement = z.infer<
  typeof executionPolicyRequirementSchema
>

export const executionPolicyViolationSchema = z.object({
  /** Zero-based position of the rule in the project's list. */
  ruleIndex: z.number().int().nonnegative(),
  requirement: executionPolicyRequirementSchema,
  reason: z.string(),
  detail: z.string(),
})
export type ExecutionPolicyViolation = z.infer<
  typeof executionPolicyViolationSchema
>

export const executionPolicyReviewerSchema = z.object({
  ruleIndex: z.number().int().nonnegative(),
  modelFamilies: z.array(z.string()),
})
export type ExecutionPolicyReviewer = z.infer<
  typeof executionPolicyReviewerSchema
>

export const executionPolicyEligibilityBodySchema = z.strictObject({
  candidates: z.array(executionPolicyCandidateSchema).min(1).max(50),
})
export type ExecutionPolicyEligibilityBody = z.infer<
  typeof executionPolicyEligibilityBodySchema
>

export const executionPolicyEligibilitySchema = z.object({
  object: z.literal('projects.execution-policy-eligibility'),
  executionId: z.string(),
  results: z.array(
    z.object({
      key: z.string(),
      eligible: z.boolean(),
      violations: z.array(executionPolicyViolationSchema),
      reviewers: z.array(executionPolicyReviewerSchema),
    })
  ),
})
export type ExecutionPolicyEligibility = z.infer<
  typeof executionPolicyEligibilitySchema
>
