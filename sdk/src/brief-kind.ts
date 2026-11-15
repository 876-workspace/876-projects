import { z } from 'zod'
import {
  contractSectionSchema,
  reportSectionsForKind,
} from './guidance/contracts.js'

export const briefKindSchema = z.enum([
  'research',
  'design',
  'plan',
  'implementation',
  'review',
  'verification',
  'documentation',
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
  template: z.string(),
  sections: z.array(contractSectionSchema),
  artifactType: z.literal('research-sources').nullable(),
  description: z.string().optional(),
})

export function reportContract(
  kind: BriefKind | 'recovery' = 'implementation'
) {
  const { template, sections } = reportSectionsForKind(kind)
  return {
    kind,
    template,
    sections: sections.map((s) => ({ ...s, synonyms: [...s.synonyms] })),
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
