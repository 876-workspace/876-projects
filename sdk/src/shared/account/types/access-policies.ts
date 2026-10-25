import * as z from 'zod'

export const sdk876PolicyRuleAttributeSchema = z.enum([
  'department',
  'position',
  'location',
  'employment-type',
  'managed-by',
])

export const sdk876PolicyRuleOperatorSchema = z.enum(['in', 'not-in'])

export const sdk876PolicyRuleConditionSchema = z.strictObject({
  attribute: sdk876PolicyRuleAttributeSchema,
  operator: sdk876PolicyRuleOperatorSchema,
  values: z.array(z.string()),
})

export const sdk876AccessPolicyRuleSchema = z.union([
  z.strictObject({
    all: z.array(sdk876PolicyRuleConditionSchema),
  }),
  z.strictObject({
    any: z.array(sdk876PolicyRuleConditionSchema),
  }),
])

export const sdk876AccessPolicyStatusSchema = z.enum([
  'active',
  'paused',
  'archived',
])

export const sdk876AccessPolicySchema = z.strictObject({
  object: z.literal('org_access_policy'),
  id: z.string(),
  organization_id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  target_group_id: z.string(),
  rule: sdk876AccessPolicyRuleSchema,
  created_by: z.string().nullable(),
  updated_by: z.string().nullable(),
  created_at: z.number().int(),
  updated_at: z.number().int(),
})

export const sdk876AccessPolicyListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(sdk876AccessPolicySchema),
  has_more: z.boolean(),
  total_count: z.number().nullable().optional(),
  url: z.string(),
})

export const sdk876AccessPolicyCreateParamsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  status: sdk876AccessPolicyStatusSchema.optional(),
  target_group_id: z.string().min(1),
  rule: sdk876AccessPolicyRuleSchema,
})

export const sdk876AccessPolicyUpdateParamsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  status: sdk876AccessPolicyStatusSchema.optional(),
  target_group_id: z.string().min(1).optional(),
  rule: sdk876AccessPolicyRuleSchema.optional(),
})

export const sdk876DeletedAccessPolicySchema = z.strictObject({
  object: z.literal('org_access_policy'),
  id: z.string(),
  deleted: z.literal(true),
})

export const sdk876PolicyMemberReasonSchema = z.strictObject({
  condition: sdk876PolicyRuleConditionSchema,
  matched: z.boolean(),
  actual: z.string().nullable(),
})

export const sdk876PolicyMemberEvaluationSchema = z.strictObject({
  membership_id: z.string(),
  matched: z.boolean(),
  action: z.enum(['add', 'remove', 'none']),
  reasons: z.array(sdk876PolicyMemberReasonSchema),
})

export const sdk876AccessPolicyReconciliationSchema = z.strictObject({
  object: z.literal('org_access_policy_reconciliation'),
  policy_id: z.string(),
  organization_id: z.string(),
  group_id: z.string(),
  invalid_rule: z.boolean(),
  to_add: z.array(z.string()),
  to_remove: z.array(z.string()),
  unchanged: z.array(z.string()),
  details: z.array(sdk876PolicyMemberEvaluationSchema),
})

export const sdk876AccessPolicyExplanationSchema = z.strictObject({
  object: z.literal('org_access_policy_explanation'),
  policy_id: z.string(),
  organization_id: z.string(),
  membership_id: z.string(),
  matched: z.boolean(),
  invalid_rule: z.boolean(),
  reasons: z.array(sdk876PolicyMemberReasonSchema),
})

export type PolicyRuleAttribute = z.infer<typeof sdk876PolicyRuleAttributeSchema>
export type PolicyRuleOperator = z.infer<typeof sdk876PolicyRuleOperatorSchema>
export type PolicyRuleCondition = z.infer<typeof sdk876PolicyRuleConditionSchema>
export type AccessPolicyRule = z.infer<typeof sdk876AccessPolicyRuleSchema>
export type AccessPolicyStatus = z.infer<typeof sdk876AccessPolicyStatusSchema>
export type AccessPolicy = z.infer<typeof sdk876AccessPolicySchema>
export type AccessPolicyList = z.infer<typeof sdk876AccessPolicyListSchema>
export type AccessPolicyCreateParams = z.infer<
  typeof sdk876AccessPolicyCreateParamsSchema
>
export type AccessPolicyUpdateParams = z.infer<
  typeof sdk876AccessPolicyUpdateParamsSchema
>
export type DeletedAccessPolicy = z.infer<typeof sdk876DeletedAccessPolicySchema>
export type PolicyMemberReason = z.infer<typeof sdk876PolicyMemberReasonSchema>
export type PolicyMemberEvaluation = z.infer<
  typeof sdk876PolicyMemberEvaluationSchema
>
export type AccessPolicyReconciliation = z.infer<
  typeof sdk876AccessPolicyReconciliationSchema
>
export type AccessPolicyExplanation = z.infer<
  typeof sdk876AccessPolicyExplanationSchema
>
