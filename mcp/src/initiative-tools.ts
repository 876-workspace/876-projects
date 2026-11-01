import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  INITIATIVE_PRIORITIES,
  INITIATIVE_STATUSES,
  INITIATIVE_HEALTHS,
  STATUS_UPDATE_HEALTHS,
  initiativeProjectSchema,
  initiativeRollupSchema,
  initiativeSchema,
  statusUpdateSchema,
} from '@876/projects/contracts'

import { requireWriteCapability } from './authorization.js'
import { hasWriteScope, type Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const initiative = z
  .string()
  .trim()
  .min(1)
  .describe('Initiative ID (ini_...) or slug.')
const project = z.string().trim().min(1).describe('Project ID or key.')
const text = (max: number) => z.string().trim().max(max)

export const initiativesListSchema = z.strictObject({
  status: z.enum(INITIATIVE_STATUSES).optional().describe('Initiative status.'),
  health: z.enum(INITIATIVE_HEALTHS).optional().describe('Initiative health.'),
  priority: z.enum(INITIATIVE_PRIORITIES).optional().describe('Priority.'),
  ownerUserId: z.string().trim().min(1).optional().describe('Owner user ID.'),
  leadTeamId: z.string().trim().min(1).optional().describe('Lead Team ID.'),
  projectId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Only Initiatives this Project is attached to (ID).'),
  parentInitiativeId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('A parent Initiative ID, or "none" for root Initiatives.'),
  q: z.string().trim().min(1).optional().describe('Name search.'),
  includeArchived: z
    .boolean()
    .optional()
    .describe('Include archived Initiatives.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Maximum Initiatives per page (1 to 100).'),
  startingAfter: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Initiative ID to page after.'),
})
export const initiativeGetSchema = z.strictObject({ initiative })
export const initiativeCreateSchema = z.strictObject({
  name: text(120).min(1).describe('Initiative name.'),
  summary: text(280).optional().describe('Short summary (280 characters).'),
  description: text(20000).optional().describe('Markdown description.'),
  status: z.enum(INITIATIVE_STATUSES).optional().describe('Initiative status.'),
  priority: z.enum(INITIATIVE_PRIORITIES).optional().describe('Priority.'),
  ownerUserId: z.string().trim().min(1).optional().describe('Owner user ID.'),
  leadTeamId: z.string().trim().min(1).optional().describe('Lead Team ID.'),
  startDate: z.number().int().optional().describe('Start date, Unix seconds.'),
  targetDate: z
    .number()
    .int()
    .optional()
    .describe('Target date, Unix seconds.'),
  parentInitiativeId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Parent Initiative ID.'),
})
export const initiativeUpdateSchema = z.strictObject({
  initiative,
  name: text(120).min(1).optional().describe('Initiative name.'),
  summary: text(280)
    .nullable()
    .optional()
    .describe('Short summary (280 characters).'),
  description: text(20000)
    .nullable()
    .optional()
    .describe('Markdown description.'),
  status: z.enum(INITIATIVE_STATUSES).optional().describe('Initiative status.'),
  priority: z.enum(INITIATIVE_PRIORITIES).optional().describe('Priority.'),
  ownerUserId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Owner user ID.'),
  leadTeamId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Lead Team ID.'),
  startDate: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe('Start date, Unix seconds.'),
  targetDate: z
    .number()
    .int()
    .nullable()
    .optional()
    .describe('Target date, Unix seconds.'),
  archived: z.boolean().optional().describe('true archives, false restores.'),
  expectedRevision: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Fails with a conflict when the stored revision differs.'),
})
export const initiativeProjectSchemaInput = z.strictObject({
  initiative,
  project,
})
export const initiativeUpdateCreateSchema = z.strictObject({
  initiative,
  health: z
    .enum(STATUS_UPDATE_HEALTHS)
    .describe(
      'Proposed health. A draft never changes Initiative health until a person publishes it; never infer it.'
    ),
  body: z
    .string()
    .max(20000)
    .optional()
    .describe('Markdown assessment: what changed, risks, what is next.'),
  requestId: z
    .string()
    .uuid()
    .optional()
    .describe('Retry key; replaying it returns the original Update.'),
})

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const
const writeHint = (idempotent: boolean, destructive = false) =>
  ({
    readOnlyHint: false,
    destructiveHint: destructive,
    idempotentHint: idempotent,
    openWorldHint: false,
  }) as const

function writeGate(config: Config) {
  if (!hasWriteScope(config))
    return toolError('projects/forbidden', 'projects:write scope is required.')
  return requireWriteCapability(config, 'goal.manage')
}

/**
 * Initiative tools. Reads are for agents; writes are orchestrator-only. There
 * is deliberately no publish tool: an Initiative Update from an agent is a
 * draft a person publishes.
 */
export function registerInitiativeTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'initiatives_list',
    {
      description:
        'List Initiatives (groups of Projects toward an outcome) with their derived rollups. Rollup percentage is null when nothing is measurable; it is never 0 for no data, and 100% never completes an Initiative. Read-only.',
      inputSchema: initiativesListSchema,
      outputSchema: z.object({
        initiatives: z.array(initiativeSchema),
        rollups: z.array(initiativeRollupSchema),
        hasMore: z.boolean(),
      }),
      annotations: readOnly,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.initiatives.list(config.organizationId, args)
      if (result.error !== null) return toolError(result.error)
      const initiatives = result.data.data
      const rollups =
        initiatives.length === 0
          ? { data: { data: [] }, error: null }
          : await client.initiatives.rollups(
              config.organizationId,
              initiatives.map((entry) => entry.id).slice(0, 50)
            )
      if (rollups.error !== null) return toolError(rollups.error)
      return toolSuccess(
        initiatives.length === 0
          ? 'No initiatives.'
          : initiatives
              .map(
                (entry) =>
                  `${entry.id} ${entry.slug} [${entry.status}/${entry.health}] ${entry.name}`
              )
              .join('\n'),
        {
          initiatives,
          rollups: rollups.data.data,
          hasMore: result.data.has_more,
        }
      )
    })
  )
  server.registerTool(
    'initiative_get',
    {
      description:
        'Retrieve one Initiative by ID or slug with its derived rollup, attached Projects, and latest Update summary. Read-only.',
      inputSchema: initiativeGetSchema,
      outputSchema: z.object({
        initiative: initiativeSchema,
        rollup: initiativeRollupSchema,
        projects: z.array(initiativeProjectSchema),
        latestUpdate: statusUpdateSchema.nullable().optional(),
      }),
      annotations: readOnly,
    },
    withToolErrorBoundary(async (args) => {
      const found = await client.initiatives.retrieve(
        config.organizationId,
        args.initiative
      )
      if (found.error !== null) return toolError(found.error)
      const [rollup, projects, updates] = await Promise.all([
        client.initiatives.rollup(config.organizationId, found.data.id),
        client.initiatives.projects.list(config.organizationId, found.data.id),
        client.initiatives.updates.list(config.organizationId, found.data.id, {
          limit: 1,
        }),
      ])
      if (rollup.error !== null) return toolError(rollup.error)
      if (projects.error !== null) return toolError(projects.error)
      const latestUpdate =
        updates.error === null &&
        updates.data?.data &&
        updates.data.data.length > 0
          ? updates.data.data[0]
          : null
      return toolSuccess(
        `${found.data.id} [${found.data.status}/${found.data.health}] ${found.data.name}`,
        {
          initiative: found.data,
          rollup: rollup.data,
          projects: projects.data.data,
          latestUpdate,
        }
      )
    })
  )
  server.registerTool(
    'initiative_create',
    {
      description:
        'Create an Initiative (status defaults to proposed, health to no-signal). Health only changes by publishing an Update.',
      inputSchema: initiativeCreateSchema,
      outputSchema: z.object({ initiative: initiativeSchema }),
      annotations: writeHint(false),
    },
    withToolErrorBoundary(async (args) => {
      const denied = writeGate(config)
      if (denied) return denied
      const result = await client.initiatives.create(
        config.organizationId,
        args
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} ${result.data.slug}`, {
        initiative: result.data,
      })
    })
  )
  server.registerTool(
    'initiative_update',
    {
      description:
        'Update Initiative fields, or archive/restore it with archived. Pass expectedRevision to avoid overwriting a concurrent edit. Archiving never touches child Initiatives.',
      inputSchema: initiativeUpdateSchema,
      outputSchema: z.object({ initiative: initiativeSchema }),
      annotations: writeHint(true),
    },
    withToolErrorBoundary(async (args) => {
      const denied = writeGate(config)
      if (denied) return denied
      const { initiative: ref, ...input } = args
      const result = await client.initiatives.update(
        config.organizationId,
        ref,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} [${result.data.status}] revision ${result.data.revision}`,
        { initiative: result.data }
      )
    })
  )
  server.registerTool(
    'initiative_project_attach',
    {
      description:
        'Attach a Project to an Initiative. Attaching a Project that is already attached fails with a conflict.',
      inputSchema: initiativeProjectSchemaInput,
      outputSchema: z.object({ link: initiativeProjectSchema }),
      annotations: writeHint(false),
    },
    withToolErrorBoundary(async (args) => {
      const denied = writeGate(config)
      if (denied) return denied
      const result = await client.initiatives.projects.attach(
        config.organizationId,
        args.initiative,
        { projectId: args.project }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.initiativeId} <- ${result.data.projectId}`,
        {
          link: result.data,
        }
      )
    })
  )
  server.registerTool(
    'initiative_project_detach',
    {
      description:
        'Detach a Project from an Initiative. The Project is not changed.',
      inputSchema: initiativeProjectSchemaInput,
      outputSchema: z.object({ detached: z.boolean() }),
      annotations: writeHint(true, true),
    },
    withToolErrorBoundary(async (args) => {
      const denied = writeGate(config)
      if (denied) return denied
      const result = await client.initiatives.projects.detach(
        config.organizationId,
        args.initiative,
        args.project
      )
      if (result.error) return toolError(result.error)
      return toolSuccess('Detached.', { detached: true })
    })
  )
  server.registerTool(
    'initiative_update_create',
    {
      description:
        'Create a draft status Update on an Initiative with your proposed health and assessment. It is an unpublished agent draft with your provenance: it does not change Initiative health and a person must publish it.',
      inputSchema: initiativeUpdateCreateSchema,
      outputSchema: z.object({ update: statusUpdateSchema }),
      annotations: writeHint(false),
    },
    withToolErrorBoundary(async (args) => {
      const denied = writeGate(config)
      if (denied) return denied
      const { initiative: ref, ...input } = args
      const result = await client.initiatives.updates.create(
        config.organizationId,
        ref,
        {
          ...input,
          source: 'agent-draft',
          ...(config.defaultUserId
            ? { authorUserId: config.defaultUserId }
            : {}),
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} [${result.data.health}]`, {
        update: result.data,
      })
    })
  )
}
