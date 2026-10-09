import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  planCreateSchema,
  planUpdateSchema,
  planLinksSchema,
  plansQuerySchema,
  planSchema,
  planListSchema,
  planningCapabilities,
  planRevisionListSchema,
} from '@876/projects/contracts'
import { hasWriteScope, type Config } from './config'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'

const project = z.string().trim().min(1).describe('Existing Project ID or key.')
const ref = z.string().trim().min(1).describe('Existing Plan page ID or slug.')
const item = z.strictObject({ projectId: project, planRef: ref })
const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}
const { authorUserId: _createAuthorUserId, ...planMcpCreateFields } =
  planCreateSchema.shape
const { authorUserId: _updateAuthorUserId, ...planMcpUpdateFields } =
  planUpdateSchema.shape
void _createAuthorUserId
void _updateAuthorUserId
const planMcpCreateSchema = z.strictObject(planMcpCreateFields)
const planMcpUpdateSchema = z
  .strictObject(planMcpUpdateFields)
  .refine(
    (value) =>
      ['title', 'body', 'kind', 'status', 'summary'].some(
        (key) => key in value
      ),
    { message: 'Provide a plan change.' }
  )

export function registerPlanningTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'capture_develop_into_plan',
    {
      description:
        'Develop an inbox Capture into a draft Plan, preserving its original source and body. Does not create an Issue or start execution.',
      inputSchema: z.strictObject({
        projectId: project,
        captureId: z.string().min(1).describe('Existing inbox Capture ID.'),
        authorExecutionId: z
          .string()
          .min(1)
          .optional()
          .describe('Existing AgentExecution author ID.'),
      }),
      outputSchema: z.object({ plan: planSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.captures.developIntoPlan(
        config.organizationId,
        args.captureId,
        { projectId: args.projectId, authorExecutionId: args.authorExecutionId }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`Plan: ${result.data.webUrl}`, { plan: result.data })
    })
  )
  server.registerTool(
    'planning_capabilities_get',
    {
      description:
        'Discover implemented planning formats and capabilities. Repository, harness and user planning conventions take precedence. This does not prescribe a planning process.',
      inputSchema: z.strictObject({}),
      outputSchema: z.object({
        supportedDocumentFormats: z.array(z.string()),
        supportedBlocks: z.array(z.string()),
        interactiveHtml: z.boolean(),
        maxInteractiveArtifactBytes: z.number(),
        planUrlsSupported: z.boolean(),
        richComments: z.boolean(),
        associationTargets: z.object({
          readable: z.array(z.string()),
          writable: z.array(z.string()),
        }),
      }),
      annotations: read,
    },
    async () =>
      toolSuccess(JSON.stringify(planningCapabilities), planningCapabilities)
  )

  server.registerTool(
    'plans_list',
    {
      description:
        'List bounded Plan summaries without bodies. Plans describe intent; Phases group outcomes. Neither status nor edits start execution.',
      inputSchema: plansQuerySchema.extend({ projectId: project }),
      outputSchema: z.object({ plans: planListSchema }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const { projectId, ...query } = args
      const result = await client.plans.list(
        config.organizationId,
        projectId,
        query
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (plan) => `${plan.id} ${plan.title} [${plan.status}] ${plan.webUrl}`
          )
          .join('\n') || 'No plans.',
        { plans: result.data }
      )
    })
  )
  server.registerTool(
    'plan_get',
    {
      description:
        'Read one Plan, its Wiki body, associations, authorship and exact Run revision pins.',
      inputSchema: item,
      outputSchema: z.object({ plan: planSchema }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.plans.retrieve(
        config.organizationId,
        args.projectId,
        args.planRef
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.title}\n${result.data.page.body}\nPlan: ${result.data.webUrl}`,
        { plan: result.data }
      )
    })
  )
  server.registerTool(
    'plan_create',
    {
      description:
        'Create a draft planning document over Wiki without creating Issues or starting a Run. Use implementation_plan_upsert for canonical Issue plans.',
      inputSchema: z.strictObject({
        projectId: project,
        input: planMcpCreateSchema.describe(
          'Plan content, lifecycle and verified associations.'
        ),
      }),
      outputSchema: z.object({ plan: planSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.plans.create(
        config.organizationId,
        args.projectId,
        args.input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`Plan: ${result.data.webUrl}`, { plan: result.data })
    })
  )
  server.registerTool(
    'plan_update',
    {
      description:
        'Revise a generic Plan with human or AgentExecution authorship. No approval gate or automatic execution. Canonical Issue plans use implementation_plan_upsert.',
      inputSchema: item.extend({
        input: planMcpUpdateSchema.describe(
          'Changed content or lifecycle fields and revision author.'
        ),
      }),
      outputSchema: z.object({ plan: planSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.plans.update(
        config.organizationId,
        args.projectId,
        args.planRef,
        args.input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`Plan: ${result.data.webUrl}`, { plan: result.data })
    })
  )
  server.registerTool(
    'plan_links_update',
    {
      description:
        'Replace Plan associations using verified existing target IDs. Canonical Issue ownership is retained. Software Entity writes require the catalog resolver.',
      inputSchema: item.extend({
        associations: planLinksSchema.describe(
          'Complete replacement set, at most 100 unique links.'
        ),
        authorExecutionId: z
          .string()
          .min(1)
          .optional()
          .describe('Existing AgentExecution author ID.'),
      }),
      outputSchema: z.object({ plan: planSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.plans.linksUpdate(
        config.organizationId,
        args.projectId,
        args.planRef,
        args.associations,
        { authorExecutionId: args.authorExecutionId }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`Plan: ${result.data.webUrl}`, { plan: result.data })
    })
  )
  server.registerTool(
    'plan_history',
    {
      description:
        'Read bounded Wiki revision history and authorship for one Plan.',
      inputSchema: item.extend({
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Maximum revisions, from 1 to 100.'),
        starting_after: z
          .string()
          .min(1)
          .optional()
          .describe('Last revision ID from the previous result.'),
      }),
      outputSchema: z.object({
        revisions: planRevisionListSchema,
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.plans.history(
        config.organizationId,
        args.projectId,
        args.planRef,
        { limit: args.limit, starting_after: args.starting_after }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(JSON.stringify(result.data), {
        revisions: result.data,
      })
    })
  )
  server.registerTool(
    'plan_export',
    {
      description: 'Export one Plan as Markdown with its stable web URL.',
      inputSchema: item,
      outputSchema: z.object({
        export: z.object({
          object: z.literal('projects.plan-export'),
          format: z.literal('markdown'),
          title: z.string(),
          body: z.string(),
          webUrl: z.string(),
        }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.plans.export(
        config.organizationId,
        args.projectId,
        args.planRef
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(result.data.body, { export: result.data })
    })
  )
}
