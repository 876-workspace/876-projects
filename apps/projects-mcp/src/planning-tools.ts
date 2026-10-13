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
  planExportFormatSchema,
  planExportSchema,
  planningCapabilities,
  planRevisionListSchema,
  planArtifactCreateSchema,
  planArtifactDetailSchema,
  planArtifactResolveSchema,
  planArtifactSchema,
  planArtifactUploadOpenSchema,
  planArtifactUploadSessionSchema,
  planArtifactVersionCreateSchema,
  planArtifactVersionSchema,
  normalizePlanTitle,
  planSupersedeSchema,
  planLineageSchema,
} from '@876/projects/contracts'
import { requireWriteCapability } from './authorization'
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
const { authorUserId: _artifactAuthorUserId, ...planMcpArtifactCreateFields } =
  planArtifactCreateSchema.shape
const {
  authorUserId: _artifactVersionAuthorUserId,
  ...planMcpArtifactVersionFields
} = planArtifactVersionCreateSchema.shape
void _artifactAuthorUserId
void _artifactVersionAuthorUserId
const planMcpArtifactCreateSchema = z.strictObject(planMcpArtifactCreateFields)
const planMcpArtifactVersionCreateSchema = z.strictObject(
  planMcpArtifactVersionFields
)
const planMcpCreateSchema = z.strictObject(planMcpCreateFields)
const planMcpUpdateSchema = z
  .strictObject({
    ...planMcpUpdateFields,
    expectedRevisionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Current revision ID from plan_get (page.currentRevisionId); the write is rejected when stale.'
      ),
  })
  .refine(
    (value) =>
      ['title', 'body', 'content', 'kind', 'status', 'summary'].some(
        (key) => key in value
      ),
    { message: 'Provide a plan change.' }
  )

// Agent plan writes enforce subject-only titles at the MCP boundary: the UI
// already renders kind badges, so an "Plan" affix is stripped
// before the write. Human web writes bypass MCP and are never rewritten.
export function withSubjectOnlyTitle<T extends object>(
  input: T & { title?: string }
): T {
  if (input.title === undefined) return input
  return { ...input, title: normalizePlanTitle(input.title) }
}

export function registerPlanningTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'plan_supersede',
    {
      description:
        'Replace current plans with an existing successor atomically. Preserves history and revision-pinned evidence, records lineage and activity, and updates the target primary plan. Does not start execution.',
      inputSchema: z.strictObject({
        projectId: project,
        planRef: ref,
        ...planSupersedeSchema.omit({ authorUserId: true }).shape,
        authorExecutionId: z
          .string()
          .min(1)
          .describe(
            'Actual execution submitting this AI mutation; required to preserve provenance.'
          ),
      }),
      outputSchema: z.object({ lineage: planLineageSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const { projectId, planRef, ...input } = args
      const result = await client.plans.supersede(
        config.organizationId,
        projectId,
        planRef,
        { ...input, authorUserId: config.defaultUserId }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess('Plan superseded.', { lineage: result.data })
    })
  )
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
          .describe('Existing Execution author ID.'),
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
        exportFormats: z.array(z.string()),
        exportAssetBudgets: z.object({
          perAssetBytes: z.number(),
          totalBytes: z.number(),
          maxAssets: z.number(),
        }),
        artifactBounds: z.object({
          maxSourceBytes: z.number(),
          maxFallbackBytes: z.number(),
          maxSummaryChars: z.number(),
        }),
        interactiveHtml: z.boolean(),
        maxInteractiveArtifactBytes: z.number(),
        planUrlsSupported: z.boolean(),
        richComments: z.boolean(),
        softwareEntities: z.object({
          read: z.boolean(),
          write: z.boolean(),
          kinds: z.array(z.string()),
          profiles: z.array(z.string()),
        }),
        codeReferences: z.boolean(),
        changeTour: z.boolean(),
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
        'List bounded Plan summaries without bodies. Plans describe intent; Milestones group Issues. Neither status nor edits start execution.',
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
        'Create a draft planning document over Wiki without creating Issues or starting a Run. Supply a subject-only title (no "Plan" prefix or suffix; kind badges render separately). Use issue_plan_upsert for canonical Issue plans.',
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
      const planAuthz = requireWriteCapability(config, 'documentation.manage')
      if (planAuthz) return planAuthz
      const result = await client.plans.create(
        config.organizationId,
        args.projectId,
        withSubjectOnlyTitle(args.input)
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(`Plan: ${result.data.webUrl}`, { plan: result.data })
    })
  )
  server.registerTool(
    'plan_update',
    {
      description:
        'Revise a generic Plan with human or Execution authorship. Requires the current revision ID from plan_get; stale writes are rejected. Accepts Markdown bodies or RichDoc content (not both). Titles stay subject-only (no "Plan" affix). No approval gate or automatic execution. Canonical Issue plans use issue_plan_upsert.',
      inputSchema: item.extend({
        input: planMcpUpdateSchema.describe(
          'Changed content or lifecycle fields, revision author, and the required concurrency token.'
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
      const planAuthz = requireWriteCapability(config, 'documentation.manage')
      if (planAuthz) return planAuthz
      const result = await client.plans.update(
        config.organizationId,
        args.projectId,
        args.planRef,
        withSubjectOnlyTitle(args.input)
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
          .describe('Existing Execution author ID.'),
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
      const planAuthz = requireWriteCapability(config, 'documentation.manage')
      if (planAuthz) return planAuthz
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
      description:
        'Export one Plan as Markdown, semantic static HTML, or self-contained HTML with its stable web URL. HTML builds on the sanitized static renderer and never executes scripts; self-contained output embeds approved images within budget and discloses remote references.',
      inputSchema: z.strictObject({
        projectId: project,
        planRef: ref,
        format: planExportFormatSchema
          .optional()
          .describe('Export profile; defaults to markdown.'),
        revisionId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            'Exact revision ID to export; defaults to the current revision.'
          ),
      }),
      outputSchema: z.object({ export: planExportSchema }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.plans.export(
        config.organizationId,
        args.projectId,
        args.planRef,
        {
          ...(args.format ? { format: args.format } : {}),
          ...(args.revisionId ? { revisionId: args.revisionId } : {}),
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(result.data.body, { export: result.data })
    })
  )
  server.registerTool(
    'plan_artifact_create',
    {
      description:
        'Create an interactive-HTML artifact shell (title, description) for later versioned uploads. Versions are immutable; Plans pin exact versions.',
      inputSchema: z.strictObject({
        projectId: project,
        input: planMcpArtifactCreateSchema.describe(
          'Artifact title, description, and Execution author. Human authorship is never accepted from agents.'
        ),
      }),
      outputSchema: z.object({ artifact: planArtifactSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.planArtifacts.create(
        config.organizationId,
        args.projectId,
        args.input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Artifact ${result.data.id} version ${result.data.currentVersion}.`,
        { artifact: result.data }
      )
    })
  )
  server.registerTool(
    'plan_artifact_upload',
    {
      description:
        'Open a signed upload session for one HTML source file (text/html only, 1 MiB ceiling). PUT the bytes to the returned URL, then call plan_artifact_publish.',
      inputSchema: z.strictObject({
        projectId: project,
        artifactRef: z.string().trim().min(1).describe('Existing artifact ID.'),
        input: planArtifactUploadOpenSchema.describe(
          'Declared content type, byte size, and file name.'
        ),
      }),
      outputSchema: z.object({ session: planArtifactUploadSessionSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.planArtifacts.openUpload(
        config.organizationId,
        args.projectId,
        args.artifactRef,
        args.input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `PUT ${args.input.sizeBytes} bytes to the session URL, then publish.`,
        { session: result.data }
      )
    })
  )
  server.registerTool(
    'plan_artifact_publish',
    {
      description:
        'Publish an uploaded HTML file as a new immutable artifact version with its static fallback and searchable summary. Source bytes are never indexed and never execute outside the sandbox.',
      inputSchema: z.strictObject({
        projectId: project,
        artifactRef: z.string().trim().min(1).describe('Existing artifact ID.'),
        input: planMcpArtifactVersionCreateSchema.describe(
          'Upload session, fallback, summary, Execution author, and optional expected version. Human authorship is never accepted from agents.'
        ),
      }),
      outputSchema: z.object({ version: planArtifactVersionSchema }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      const result = await client.planArtifacts.publishVersion(
        config.organizationId,
        args.projectId,
        args.artifactRef,
        args.input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Published artifact ${result.data.artifactId} version ${result.data.version}.`,
        { version: result.data }
      )
    })
  )
  server.registerTool(
    'plan_artifact_get',
    {
      description:
        'Read one artifact with its immutable versions, pins, and fallbacks.',
      inputSchema: z.strictObject({
        projectId: project,
        artifactRef: z.string().trim().min(1).describe('Existing artifact ID.'),
      }),
      outputSchema: z.object({ artifact: planArtifactDetailSchema }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.planArtifacts.retrieve(
        config.organizationId,
        args.projectId,
        args.artifactRef
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(result.data.artifact.title, {
        artifact: result.data,
      })
    })
  )
  server.registerTool(
    'plan_artifact_resolve',
    {
      description:
        'Resolve one exact pinned artifact version for rendering. Revoked pins report unavailable with their stored fallback and are never repointed.',
      inputSchema: z.strictObject({
        projectId: project,
        artifactRef: z.string().trim().min(1).describe('Existing artifact ID.'),
        version: z.number().int().min(1).describe('Exact version number.'),
      }),
      outputSchema: z.object({ resolution: planArtifactResolveSchema }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const result = await client.planArtifacts.resolve(
        config.organizationId,
        args.projectId,
        args.artifactRef,
        args.version
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.available
          ? `Version ${result.data.version} available.`
          : `Version ${result.data.version} unavailable; use the stored fallback.`,
        { resolution: result.data }
      )
    })
  )
}
