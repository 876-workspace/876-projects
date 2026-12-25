import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { issueTemplateDefinitionSchema } from '@876/projects/contracts'
import type { TemplateDefinition } from '@876/projects'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { CREATES, DELETES, READS, UPDATES } from './record-annotations.js'
import { teamActor } from './team-actor.js'

const template = z.string().trim().min(1).describe('Template ID.')
const name = z.string().trim().min(1).max(120).describe('Template name.')
const description = z
  .string()
  .trim()
  .max(2000)
  .nullable()
  .describe('What the template is for.')
const team = z
  .string()
  .trim()
  .min(1)
  .describe('Team ID that owns the template. Omit for the whole workspace.')
const projectDefinition = z
  .record(z.string(), z.unknown())
  .describe(
    '{schemaVersion:1, project?, goals?, taskLists?, workItems?, dependencies?, budgetDefaults?}. The API checks it.'
  )
const issueDefinition = issueTemplateDefinitionSchema.describe(
  '{schemaVersion:1, defaults, requiredFields?, subIssues?}.'
)

export const templateCreateSchema = z.strictObject({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('Kebab-case key.'),
  name,
  definition: projectDefinition,
  description: description.optional(),
  team: team.optional(),
})
export const templateUpdateSchema = z.strictObject({
  template,
  name: name.optional(),
  definition: projectDefinition.optional(),
  description: description.optional(),
})
export const issueTemplateCreateSchema = z.strictObject({
  name,
  definition: issueDefinition,
  description: description.optional(),
  team: team.optional(),
})
export const issueTemplateUpdateSchema = z.strictObject({
  template,
  name: name.optional(),
  definition: issueDefinition.optional(),
  description: description.optional(),
})

export function registerTemplateTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'template.create',
    {
      description: 'Create a template that new projects can start from.',
      inputSchema: templateCreateSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async ({ team, definition, ...input }) => {
      const result = await client.projectTemplates.create(
        config.organizationId,
        {
          ...input,
          definition: definition as unknown as TemplateDefinition,
          ...(team ? { teamId: team } : {}),
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        template: result.data,
      })
    })
  )
  server.registerTool(
    'template.update',
    {
      description: 'Change the name or definition of a project template.',
      inputSchema: templateUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async ({ template: id, definition, ...input }) => {
      const result = await client.projectTemplates.update(
        config.organizationId,
        id,
        {
          ...input,
          ...(definition
            ? { definition: definition as unknown as TemplateDefinition }
            : {}),
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        template: result.data,
      })
    })
  )
  server.registerTool(
    'template.delete',
    {
      description: 'Delete a project template. Projects made from it stay.',
      inputSchema: z.strictObject({ template }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.projectTemplates.delete(
        config.organizationId,
        args.template
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} deleted`, {
        template: result.data,
      })
    })
  )
  server.registerTool(
    'issue_template.list',
    {
      description: 'List the Issue templates of the workspace or of a Team.',
      inputSchema: z.strictObject({
        team: team.optional().describe("Also list this Team's templates."),
      }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.issueTemplates.list(
        config.organizationId,
        args.team ? { teamId: args.team } : {},
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        [
          `${result.data.data.length} Issue templates`,
          ...result.data.data.map((row) => `${row.id} — ${row.name}`),
        ].join('\n'),
        { templates: result.data.data }
      )
    })
  )
  server.registerTool(
    'issue_template.get',
    {
      description: 'Read one Issue template with its definition.',
      inputSchema: z.strictObject({ template }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.issueTemplates.retrieve(
        config.organizationId,
        args.template,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} — ${result.data.name}\n${JSON.stringify(result.data.definition)}`,
        { template: result.data }
      )
    })
  )
  server.registerTool(
    'issue_template.create',
    {
      description: 'Create a template that new Issues can start from.',
      inputSchema: issueTemplateCreateSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async ({ team, ...input }) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.issueTemplates.create(
        config.organizationId,
        { ...input, ...(team ? { teamId: team } : {}) },
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        template: result.data,
      })
    })
  )
  server.registerTool(
    'issue_template.update',
    {
      description: 'Change the name or definition of an Issue template.',
      inputSchema: issueTemplateUpdateSchema,
      annotations: UPDATES,
    },
    withToolErrorBoundary(async ({ template: id, ...input }) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.issueTemplates.update(
        config.organizationId,
        id,
        input,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} — ${result.data.name}`, {
        template: result.data,
      })
    })
  )
  server.registerTool(
    'issue_template.delete',
    {
      description: 'Delete an Issue template. Issues made from it stay.',
      inputSchema: z.strictObject({ template }),
      annotations: DELETES,
    },
    withToolErrorBoundary(async (args) => {
      const actor = await teamActor(client, config)
      if (actor.refused) return actor.refused
      const result = await client.issueTemplates.delete(
        config.organizationId,
        args.template,
        actor.options
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} deleted`, {
        template: result.data,
      })
    })
  )
}
