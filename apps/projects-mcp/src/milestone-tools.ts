import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  milestoneDetailSchema,
  trackingWarningSchema,
  lintMilestone,
} from '@876/projects/contracts'
import { hasWriteScope, type Config } from './config'
import { requireWriteCapability } from './authorization'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'
import { humanTitleWarnings } from './planning-diagnostics'

const fields = {
  name: z.string().trim().min(1).max(100).describe('Milestone name.'),
  description: z
    .string()
    .nullable()
    .optional()
    .describe('Purpose, scope and exit criteria in Markdown.'),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(280)
    .nullable()
    .optional()
    .describe('Plain-language milestone summary, up to 280 characters.'),
  ownerUserId: z
    .string()
    .min(1)
    .nullable()
    .optional()
    .describe('Existing user ID owning this milestone.'),
  startDate: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe('Planned start as Unix seconds.'),
  targetDate: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe('Target date as Unix seconds; not a Cycle.'),
}
export const milestoneCreateSchema = z.strictObject({
  titleSource: z
    .enum(['user', 'agent', 'import'])
    .optional()
    .describe('Provenance of the submitted name; preserve exact user names.'),
  overrideStructure: z
    .boolean()
    .optional()
    .describe(
      'Explicit override of an agent-generated phase name; preserve exact user names with titleSource=user.'
    ),
  projectId: z.string().min(1).describe('Existing Project database ID.'),
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('Stable kebab-case key within the Project.'),
  ...fields,
})
export const milestoneUpdateSchema = z.strictObject({
  titleSource: z
    .enum(['user', 'agent', 'import'])
    .optional()
    .describe('Provenance of the submitted name; preserve exact user names.'),
  overrideStructure: z
    .boolean()
    .optional()
    .describe('Explicit override of an agent-generated structural name.'),
  milestone: z.string().min(1).describe('Existing Milestone database ID.'),
  ...z.object(fields).partial().shape,
})

export function registerMilestoneWriteTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'milestone_create',
    {
      description:
        'Create a Milestone after a bounded milestones_list search. Use only for a meaningful result spanning several Issues with recognizable exit criteria. Plan headings, numbered waves, implementation layers, Steps and delegated Briefs are never Milestones. Naming warnings suggest only and preserve submitted titles. Does not start execution.',
      inputSchema: milestoneCreateSchema,
      outputSchema: z.object({
        milestone: milestoneDetailSchema,
        trackingWarnings: z.array(trackingWarningSchema),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const milestoneAuthz = requireWriteCapability(config, 'milestone.manage')
      if (milestoneAuthz) return milestoneAuthz
      const { titleSource, overrideStructure, ...input } = args
      const lints =
        titleSource === 'user'
          ? []
          : lintMilestone({ name: args.name, contributingIssueCount: 0 })
      if (
        !overrideStructure &&
        lints.some((lint) => lint.code === 'MILESTONE_LOOKS_LIKE_PHASE')
      )
        return toolError({
          code: 'projects/milestone-structural-wrapper',
          message:
            'Name the observable outcome; plan position belongs in the Issue Plan or Step metadata. Preserve exact user names with titleSource=user.',
        })
      const result = await client.milestones.create(
        config.organizationId,
        input
      )
      if (result.error) return toolError(result.error)
      const trackingWarnings =
        titleSource === 'user'
          ? []
          : [
              ...humanTitleWarnings(args.name, args.key),
              ...lints.map((lint) => ({
                code: lint.code,
                message: lint.message,
              })),
            ]
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        milestone: result.data,
        trackingWarnings,
      })
    })
  )
  server.registerTool(
    'milestone_update',
    {
      description:
        'Refine the name, dates or owner of an existing Milestone. Issue membership uses issue_update.milestoneId; Milestone completion is separate from Run completion.',
      inputSchema: milestoneUpdateSchema,
      outputSchema: z.object({
        milestone: milestoneDetailSchema,
        trackingWarnings: z.array(trackingWarningSchema),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const milestoneAuthz = requireWriteCapability(config, 'milestone.manage')
      if (milestoneAuthz) return milestoneAuthz
      const { milestone, titleSource, overrideStructure, ...input } = args
      let lints =
        titleSource === 'user' || !input.name
          ? []
          : lintMilestone({ name: input.name, contributingIssueCount: 0 })
      if (
        !overrideStructure &&
        lints.some((lint) => lint.code === 'MILESTONE_LOOKS_LIKE_PHASE')
      )
        return toolError({
          code: 'projects/milestone-structural-wrapper',
          message:
            'Name the observable outcome; plan position belongs in Plan/Step metadata.',
        })
      if (input.name && titleSource !== 'user') {
        const linked = await client.issues.list(config.organizationId, {
          milestoneId: milestone,
          limit: 2,
        })
        if (linked.error) return toolError(linked.error)
        lints = lintMilestone({
          name: input.name,
          contributingIssueCount:
            linked.data.total_count ?? linked.data.data.length,
          duplicatesSingleIssue:
            linked.data.data.length === 1 &&
            linked.data.data[0]?.title === input.name,
        })
      }
      const result = await client.milestones.update(
        config.organizationId,
        milestone,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        milestone: result.data,
        trackingWarnings: lints.map((lint) => ({
          code: lint.code,
          message: lint.message,
        })),
      })
    })
  )
}
