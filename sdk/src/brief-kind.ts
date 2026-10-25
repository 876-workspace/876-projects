import { z } from 'zod'

export const briefKindSchema = z.enum([
  'research', 'design', 'plan', 'implementation', 'review', 'verification', 'other',
])
export type BriefKind = z.infer<typeof briefKindSchema>

export const researchSourcesSchema = z.strictObject({
  sources: z.array(z.strictObject({
    url: z.url({ protocol: /^https?$/ }).max(4000),
    title: z.string().trim().min(1).max(1000),
    claim: z.string().trim().min(1).max(5000),
    verified: z.boolean(),
  })).max(200),
})

export const reportContractSchema = z.object({
  kind: briefKindSchema,
  requiredSections: z.array(z.string()),
  artifactType: z.literal('research-sources').nullable(),
})

export function reportContract(kind: BriefKind = 'implementation') {
  const sections: Record<BriefKind, string[]> = {
    research: ['Findings', 'Sources', 'Unverified', 'Recommendation'],
    design: ['Design', 'Alternatives', 'Tradeoffs', 'Recommendation'],
    plan: ['Objective', 'Steps', 'Dependencies', 'Verification'],
    implementation: ['Changes', 'Verification', 'Remaining risks'],
    review: ['Findings', 'Severity', 'Recommendation'],
    verification: ['Checks', 'Evidence', 'Result'],
    other: ['Findings', 'Result'],
  }
  return { kind, requiredSections: sections[kind], artifactType: kind === 'research' ? 'research-sources' as const : null }
}

export const workflowTemplateSchema = z.enum(['research-only', 'research-then-implement', 'implement-review'])
export type WorkflowTemplate = z.infer<typeof workflowTemplateSchema>
