import { z } from 'zod'

export const briefKindSchema = z.enum([
  'research',
  'design',
  'plan',
  'implementation',
  'review',
  'verification',
  'other',
])
export type BriefKind = z.infer<typeof briefKindSchema>

export const researchSourcesSchema = z.strictObject({
  sources: z
    .array(
      z.strictObject({
        url: z.url({ protocol: /^https?$/ }).max(4000),
        title: z.string().trim().min(1).max(1000),
        claim: z.string().trim().min(1).max(5000),
        verified: z.boolean(),
      })
    )
    .max(200),
})

export const RECOVERY_REPORT_CONTRACT_DESCRIPTION =
  'Written by 876 when a worker ends without a report. It records what 876 observed (exit cause, changed paths, scope) and never proves that a check passed.'

export const reportContractSchema = z.object({
  kind: z.union([briefKindSchema, z.literal('recovery')]),
  requiredSections: z.array(z.string()),
  artifactType: z.literal('research-sources').nullable(),
  description: z.string().optional(),
})

export function reportContract(
  kind: BriefKind | 'recovery' = 'implementation'
) {
  const sections: Record<BriefKind | 'recovery', string[]> = {
    research: ['Findings', 'Sources', 'Unverified', 'Recommendation'],
    design: ['Design', 'Alternatives', 'Tradeoffs', 'Recommendation'],
    plan: ['Objective', 'Steps', 'Dependencies', 'Verification'],
    implementation: ['Changes', 'Verification', 'Remaining risks'],
    review: ['Findings', 'Severity', 'Recommendation'],
    verification: ['Checks', 'Evidence', 'Result'],
    other: ['Findings', 'Result'],
    recovery: ['Exit', 'Changes', 'Checks', 'Next action'],
  }
  return {
    kind,
    requiredSections: sections[kind],
    artifactType: kind === 'research' ? ('research-sources' as const) : null,
    ...(kind === 'recovery'
      ? { description: RECOVERY_REPORT_CONTRACT_DESCRIPTION }
      : {}),
  }
}

export const workflowTemplateSchema = z.enum([
  'research-only',
  'research-then-implement',
  'implement-review',
])
export type WorkflowTemplate = z.infer<typeof workflowTemplateSchema>
