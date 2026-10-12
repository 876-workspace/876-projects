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
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('Outcome-oriented Phase name.'),
  description: z
    .string()
    .nullable()
    .optional()
    .describe('Outcome, scope and exit criteria in Markdown.'),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(280)
    .nullable()
    .optional()
    .describe('Plain-language outcome summary, up to 280 characters.'),
  ownerUserId: z
    .string()
    .min(1)
    .nullable()
    .optional()
    .describe('Existing user ID owning this outcome.'),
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
export const phaseCreateSchema = z.strictObject({
  projectId: z.string().min(1).describe('Existing Project database ID.'),
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('Stable kebab-case key within the Project.'),
  ...fields,
})
export const phaseUpdateSchema = z.strictObject({
  phase: z.string().min(1).describe('Existing Phase database ID.'),
  ...z.object(fields).partial().shape,
})

export function registerPhaseWriteTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'phase_create',
    {
      description:
        'Create an outcome-oriented Project Phase (Milestone) after a bounded phases_list search. Use only for a meaningful outcome spanning several Issues with recognizable exit criteria. Plan headings, numbered waves, implementation layers, Steps and delegated Briefs are never Phases. Naming warnings suggest only and preserve submitted titles. Does not start execution.',
      inputSchema: phaseCreateSchema,
      outputSchema: z.object({
        phase: milestoneDetailSchema,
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
      const phaseAuthz = requireWriteCapability(config, 'phase.manage')
      if (phaseAuthz) return phaseAuthz
      const result = await client.milestones.create(config.organizationId, args)
      if (result.error) return toolError(result.error)
      const trackingWarnings = humanTitleWarnings(args.name, args.key)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        phase: result.data,
        trackingWarnings,
      })
    })
  )
  server.registerTool(
    'phase_update',
    {
      description:
        'Refine an existing Project Phase outcome, dates or owner. Issue membership uses issue_update.milestoneId; Phase completion is separate from Run completion.',
      inputSchema: phaseUpdateSchema,
      outputSchema: z.object({ phase: milestoneDetailSchema }),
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
      const phaseAuthz = requireWriteCapability(config, 'phase.manage')
      if (phaseAuthz) return phaseAuthz
      const { phase, ...input } = args
      const result = await client.milestones.update(
        config.organizationId,
        phase,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        phase: result.data,
      })
    })
  )
}
