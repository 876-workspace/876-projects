import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  milestoneDetailSchema,
  trackingWarningSchema,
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
  projectId: z.string().min(1).describe('Existing Project database ID.'),
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('Stable kebab-case key within the Project.'),
  ...fields,
})
export const milestoneUpdateSchema = z.strictObject({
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
      const result = await client.milestones.create(config.organizationId, args)
      if (result.error) return toolError(result.error)
      const trackingWarnings = humanTitleWarnings(args.name, args.key)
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
      outputSchema: z.object({ milestone: milestoneDetailSchema }),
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
      const { milestone, ...input } = args
      const result = await client.milestones.update(
        config.organizationId,
        milestone,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        milestone: result.data,
      })
    })
  )
}
