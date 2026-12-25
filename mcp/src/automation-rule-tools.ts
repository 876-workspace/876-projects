import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  automationActionSchema,
  automationDateOffsetSchema,
  automationTriggerSchema,
  layoutConditionSchema,
  type AutomationRule,
} from '@876/projects'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { CREATES, DELETES, READS, UPDATES } from './record-annotations.js'

const rule = z.string().trim().min(1).describe('Automation rule ID.')

const fields = {
  name: z.string().trim().min(1).max(200).describe('Rule name.'),
  trigger: automationTriggerSchema.describe('Event that runs the rule.'),
  actions: z
    .array(automationActionSchema)
    .min(1)
    .describe('What the rule does, in order.'),
  conditions: z
    .array(layoutConditionSchema)
    .describe('Conditions that must all hold.'),
  dateOffset: automationDateOffsetSchema
    .nullable()
    .describe('Date field and offset, for the date-offset trigger.'),
  project: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .describe('Project ID the rule applies to; null for every project.'),
  team: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .describe('Team ID the rule applies to; null for none.'),
  mode: z
    .enum(['active', 'shadow'])
    .describe('shadow records what a rule would do and changes nothing.'),
  priority: z.number().int().describe('Order among rules.'),
  developmentConditions: z
    .record(z.string(), z.unknown())
    .describe(
      'For development triggers: targetBranch, sourceBranch, repositoryId, draft.'
    ),
  webhookSecret: z
    .string()
    .min(1)
    .max(500)
    .nullable()
    .describe(
      'Signing secret for call-webhook actions. Never returned; null clears it.'
    ),
}

const optional = {
  conditions: fields.conditions.optional(),
  dateOffset: fields.dateOffset.optional(),
  project: fields.project.optional(),
  team: fields.team.optional(),
  mode: fields.mode.optional(),
  priority: fields.priority.optional(),
  developmentConditions: fields.developmentConditions.optional(),
  webhookSecret: fields.webhookSecret.optional(),
}

export const automationRuleCreateSchema = z.strictObject({
  name: fields.name,
  trigger: fields.trigger,
  actions: fields.actions,
  enabled: z.boolean().optional().describe('Whether the rule runs.'),
  ...optional,
})
export const automationRuleUpdateSchema = z.strictObject({
  rule,
  name: fields.name.optional(),
  trigger: fields.trigger.optional(),
  actions: fields.actions.optional(),
  ...optional,
})

/** The API names the scope fields `projectId` and `teamId`. */
function scope({
  project,
  team,
}: {
  project?: string | null
  team?: string | null
}) {
  return {
    ...(project !== undefined ? { projectId: project } : {}),
    ...(team !== undefined ? { teamId: team } : {}),
  }
}

const line = (row: AutomationRule) =>
  `${row.id} ${row.enabled ? 'on' : 'off'} ${row.trigger} — ${row.name}`

export function registerAutomationRuleTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'automation_rule.list',
    {
      description: 'List the automation rules with their triggers and state.',
      inputSchema: z.strictObject({}),
      annotations: READS,
    },
    withToolErrorBoundary(async () => {
      const result = await client.automationRules.list(config.organizationId)
      if (result.error) return toolError(result.error)
      return toolSuccess(
        [
          `${result.data.data.length} automation rules`,
          ...result.data.data.map(line),
        ].join('\n'),
        { rules: result.data.data }
      )
    })
  )
  server.registerTool(
    'automation_rule.get',
    {
      description: 'Read one automation rule with its conditions and actions.',
      inputSchema: z.strictObject({ rule }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.automationRules.retrieve(
        config.organizationId,
        args.rule
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${line(result.data)}\n${JSON.stringify({ conditions: result.data.conditions, actions: result.data.actions })}`,
        { rule: result.data }
      )
    })
  )
  server.registerTool(
    'automation_rule.create',
    {
      description: 'Create an automation rule that acts when an event happens.',
      inputSchema: automationRuleCreateSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async ({ project, team, ...input }) => {
      const result = await client.automationRules.create(
        config.organizationId,
        { ...input, ...scope({ project, team }) }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(line(result.data), { rule: result.data })
    })
  )
  server.registerTool(
    'automation_rule.update',
    {
      description:
        'Change the trigger, conditions or actions of an automation rule.',
      inputSchema: automationRuleUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async ({ rule: id, project, team, ...input }) => {
      const result = await client.automationRules.update(
        config.organizationId,
        id,
        { ...input, ...scope({ project, team }) }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(line(result.data), { rule: result.data })
    })
  )
  for (const [action, enabled] of [
    ['enable', true],
    ['disable', false],
  ] as const)
    server.registerTool(
      `automation_rule.${action}`,
      {
        description: enabled
          ? 'Turn an automation rule on so that its actions run.'
          : 'Turn an automation rule off without deleting it.',
        inputSchema: z.strictObject({ rule }),
        annotations: UPDATES,
      },
      withToolErrorBoundary(async (args) => {
        const result = await client.automationRules.update(
          config.organizationId,
          args.rule,
          { enabled }
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(line(result.data), { rule: result.data })
      })
    )
  server.registerTool(
    'automation_rule.delete',
    {
      description: 'Delete an automation rule so that it no longer runs.',
      inputSchema: z.strictObject({ rule }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.automationRules.remove(
        config.organizationId,
        args.rule
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} deleted`, { rule: result.data })
    })
  )
}
