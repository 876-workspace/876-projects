import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  goalDeletedSchema,
  goalDetailSchema,
  trackingWarningSchema,
  lintGoal,
} from '@876/projects/contracts'
import { hasWriteScope, type Config } from './config.js'
import { requireWriteCapability } from './authorization.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { humanTitleWarnings } from './planning-diagnostics.js'

const fields = {
  name: z.string().trim().min(1).max(100).describe('Goal name.'),
  parentGoalId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Top-level Goal ID in the same Project. Null clears the parent.'),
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
    .describe('Plain-language goal summary, up to 280 characters.'),
  ownerUserId: z
    .string()
    .min(1)
    .nullable()
    .optional()
    .describe('Existing user ID owning this goal.'),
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
export const goalCreateSchema = z.strictObject({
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
    .describe('Stable kebab-case key within the Project; made from the name when left out.')
    .optional(),
  ...fields,
})

/** A kebab-case key from a Goal's name, for a create that names none. */
export function goalKeyFromName(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  if (!words) return 'goal'
  return /^[a-z]/.test(words) ? words : `goal-${words}`
}
export const goalUpdateSchema = z.strictObject({
  titleSource: z
    .enum(['user', 'agent', 'import'])
    .optional()
    .describe('Provenance of the submitted name; preserve exact user names.'),
  overrideStructure: z
    .boolean()
    .optional()
    .describe('Explicit override of an agent-generated structural name.'),
  goal: z.string().min(1).describe('Existing Goal database ID.'),
  status: z
    .enum(['open', 'completed', 'canceled'])
    .optional()
    .describe('Set the Goal status. Omit to keep its current status.'),
  dryRun: z.boolean().optional().describe('Validate the update against the server without writing.'),
  ...z.object(fields).partial().shape,
})
export const goalDeleteSchema = z.strictObject({
  goal: z.string().min(1).describe('Existing Goal database ID.'),
  clearIssues: z
    .boolean()
    .optional()
    .describe(
      'Pass true to clear the Goal from live Issues assigned to it in the same transaction before deleting the Goal.'
    ),
})

export function registerGoalWriteTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'goal.create',
    {
      description:
        'Create a Goal after a bounded projects_read resource goal action list search. Use only for a meaningful result spanning several Issues with recognizable exit criteria. Plan headings, numbered waves, implementation layers, Steps and delegated Briefs are never Goals. Naming warnings suggest only and preserve submitted titles. Does not start execution.',
      inputSchema: goalCreateSchema,
      outputSchema: z.object({
        goal: goalDetailSchema,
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
      const goalAuthz = requireWriteCapability(config, 'goal.manage')
      if (goalAuthz) return goalAuthz
      const { titleSource, overrideStructure, ...input } = args
      const lints =
        titleSource === 'user'
          ? []
          : lintGoal({ name: args.name, contributingIssueCount: 0 })
      if (
        !overrideStructure &&
        lints.some((lint) => lint.code === 'GOAL_LOOKS_LIKE_PHASE')
      )
        return toolError({
          code: 'projects/goal-structural-wrapper',
          message:
            'Name the observable outcome; plan position belongs in the Issue Plan or Step metadata. Preserve exact user names with titleSource=user.',
        })
      const result = await client.goals.create(config.organizationId, {
        ...input,
        key: input.key ?? goalKeyFromName(input.name),
      })
      if (result.error) return toolError(result.error)
      const trackingWarnings =
        titleSource === 'user'
          ? []
          : [
              ...humanTitleWarnings(args.name, args.key ?? goalKeyFromName(args.name)),
              ...lints.map((lint) => ({
                code: lint.code,
                message: lint.message,
              })),
            ]
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        goal: result.data,
        trackingWarnings,
      })
    })
  )
  server.registerTool(
    'goal.update',
    {
      description:
        'Refine the name, summary, dates, owner or status of an existing Goal. Issue membership uses projects_write resource issue action update.goalId; Goal completion is separate from Run completion.',
      inputSchema: goalUpdateSchema,
      outputSchema: z.object({
        goal: goalDetailSchema,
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
      const goalAuthz = requireWriteCapability(config, 'goal.manage')
      if (goalAuthz) return goalAuthz
      const { goal, titleSource, overrideStructure, ...input } = args
      let lints =
        titleSource === 'user' || !input.name
          ? []
          : lintGoal({ name: input.name, contributingIssueCount: 0 })
      if (
        !overrideStructure &&
        lints.some((lint) => lint.code === 'GOAL_LOOKS_LIKE_PHASE')
      )
        return toolError({
          code: 'projects/goal-structural-wrapper',
          message:
            'Name the observable outcome; plan position belongs in Plan/Step metadata.',
        })
      if (input.name && titleSource !== 'user') {
        const linked = await client.issues.list(config.organizationId, {
          goalId: goal,
          limit: 2,
        })
        if (linked.error) return toolError(linked.error)
        lints = lintGoal({
          name: input.name,
          contributingIssueCount:
            linked.data.total_count ?? linked.data.data.length,
          duplicatesSingleIssue:
            linked.data.data.length === 1 &&
            linked.data.data[0]?.title === input.name,
        })
      }
      const result = await client.goals.update(
        config.organizationId,
        goal,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${input.dryRun ? 'Preview: ' : ''}${result.data.id} — ${result.data.name}`, {
        goal: result.data,
        trackingWarnings: lints.map((lint) => ({
          code: lint.code,
          message: lint.message,
        })),
      })
    })
  )
  server.registerTool(
    'goal.delete',
    {
      description:
        'Delete a Goal by ID and move any child Goals to the top level. If live Issues still belong to the Goal, deletion is refused with the Issue count; pass clearIssues: true to clear the Goal from those Issues and delete the Goal in the same transaction.',
      inputSchema: goalDeleteSchema,
      outputSchema: z.object({
        goal: goalDeletedSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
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
      const goalAuthz = requireWriteCapability(config, 'goal.manage')
      if (goalAuthz) return goalAuthz
      const result = await client.goals.delete(
        config.organizationId,
        args.goal,
        args.clearIssues !== undefined
          ? { clearIssues: args.clearIssues }
          : undefined
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} deleted`, {
        goal: result.data,
      })
    })
  )
}
