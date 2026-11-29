import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  behaviourCategorySchema,
  behaviourChangeInputSchema,
  behaviourChangePatchSchema,
  glossaryStatusSchema,
  glossaryTermInputSchema,
  glossaryTermPatchSchema,
  knowledgeSourceInputSchema,
  knowledgeSourceKindSchema,
  knowledgeSourceStateSchema,
  lifecycleDefinitionInputSchema,
  softwareExampleInputSchema,
  softwareExamplePatchSchema,
  softwareSettingInputSchema,
  softwareStatementInputSchema,
  softwareStatementPatchSchema,
  statementIntentSchema,
  statementKindSchema,
  statementObservedSchema,
} from '@876/projects/contracts'

import {
  effectiveAuthorityRole,
  requireReadCapability,
  requireToolCapability,
  requireWriteCapability,
} from './authorization.js'
import type { Config } from './config.js'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'

const PROJECT_ID_PATTERN = /^(?:prj_|proj_)/i

const hiddenGlossaryTermError = () =>
  toolError({
    code: 'projects/glossary-term-not-found',
    message: 'The term could not be found.',
  })

const hiddenKnowledgeSourceError = () =>
  toolError({
    code: 'projects/knowledge-source-not-found',
    message: 'The knowledge source could not be found.',
  })

/**
 * Checks capability/write scope first, resolves a project key (e.g. `PROJ`)
 * to its canonical project ID when a non-orchestrator needs project-grant
 * verification, then enforces the resource-scoped capability check.
 */
export async function authorizeProjectRef(
  client: ProjectsOperatorClient,
  config: Config,
  projectRef: string,
  capability:
    | 'software.read'
    | 'software_change.propose'
    | 'run.read'
    | 'software.manage',
  access: 'read' | 'write',
  extraResource?: { runId?: string }
): Promise<
  { projectId: string; error: null } | { projectId: null; error: ToolResult }
> {
  const toolDenied = requireToolCapability(config, capability, access)
  if (toolDenied) return { projectId: null, error: toolDenied }
  let canonicalId = projectRef
  if (
    !PROJECT_ID_PATTERN.test(projectRef) &&
    effectiveAuthorityRole(config) !== 'orchestrator'
  ) {
    const project = await client.projects.retrieve(
      config.organizationId,
      projectRef
    )
    if (project.error)
      return { projectId: null, error: toolError(project.error) }
    canonicalId = project.data.id
  }
  const resource = {
    projectId: canonicalId,
    ...(extraResource?.runId ? { runId: extraResource.runId } : {}),
  }
  const denied =
    access === 'write'
      ? requireWriteCapability(config, capability, resource)
      : requireReadCapability(config, capability, resource)
  if (denied) return { projectId: null, error: denied }
  return { projectId: canonicalId, error: null }
}

/**
 * Resolves the repository IDs linked to a delegated principal's granted project
 * so knowledge_source operations enforce `grant.projectId` even when MCP runs
 * with a service key + `config.principal`.
 */
async function grantedRepositoryIds(
  client: ProjectsOperatorClient,
  config: Config
): Promise<
  | { repositoryIds: Set<string> | null; error: null }
  | { repositoryIds: null; error: ToolResult }
> {
  const grantProjectId = config.principal?.grant.projectId
  if (!grantProjectId) return { repositoryIds: null, error: null }
  const repos = await client.delivery.repositories.listByProject(
    config.organizationId,
    grantProjectId
  )
  if (repos.error) return { repositoryIds: null, error: toolError(repos.error) }
  return {
    repositoryIds: new Set(repos.data.data.map((link) => link.repositoryId)),
    error: null,
  }
}

const projectId = z
  .string()
  .trim()
  .min(1)
  .describe('Existing Project ID or key.')
const id = z.string().trim().min(1).describe('Record ID.')
const entityRef = z
  .string()
  .trim()
  .min(1)
  .describe('Software Entity ID, key or slug.')
const limit = z
  .number()
  .int()
  .min(1)
  .max(50)
  .optional()
  .describe('Page size, up to 50.')
const startingAfter = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe('Pagination cursor from a previous page.')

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
const upsert = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

export function registerKnowledgeTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
): void {
  // -- Statements -------------------------------------------------------------

  server.registerTool(
    'statement.list',
    {
      description:
        'List statements of agreed and observed behaviour in a Project, filtered by entity, kind, intent, observed state or text.',
      inputSchema: z.strictObject({
        projectId,
        entity: entityRef.optional().describe('Software Entity filter.'),
        kind: statementKindSchema.optional().describe('Statement kind filter.'),
        intent: statementIntentSchema.optional().describe('Intent filter.'),
        observed: statementObservedSchema
          .optional()
          .describe('Observed behaviour filter.'),
        q: z.string().trim().min(1).max(160).optional().describe('Text query.'),
        limit,
        startingAfter,
      }),
      outputSchema: z.object({
        statements: z.array(
          z.object({ id: z.string(), key: z.string(), title: z.string() })
        ),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.statements.list(
        config.organizationId,
        auth.projectId,
        {
          entity: args.entity,
          kind: args.kind,
          intent: args.intent,
          observed: args.observed,
          q: args.q,
          limit: args.limit,
          starting_after: args.startingAfter,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `${row.id} [${row.kind}] ${row.title} (intent=${row.facts.agreed}, observed=${row.facts.observed}, verified=${row.facts.verified}, reviewed=${row.facts.reviewed}): ${row.statement.slice(0, 180)}`
          )
          .join('\n') || 'No statements.',
        { statements: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'statement.get',
    {
      description:
        'Read one statement with its four facts (agreed, observed, verified, reviewed).',
      inputSchema: z.strictObject({ projectId, id }),
      outputSchema: z.object({
        statement: z.object({ id: z.string(), title: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.statements.retrieve(
        config.organizationId,
        auth.projectId,
        args.id
      )
      if (result.error) return toolError(result.error)
      const row = result.data
      return toolSuccess(
        `${row.id} ${row.title} (r${row.revision}, intent=${row.facts.agreed}, observed=${row.facts.observed}, verified=${row.facts.verified}, reviewed=${row.facts.reviewed})\n${row.statement}`,
        { statement: row }
      )
    })
  )

  server.registerTool(
    'statement.history',
    {
      description:
        'Read previous revisions of a statement in a Project, including revision notes and timestamps.',
      inputSchema: z.strictObject({ projectId, id }),
      outputSchema: z.object({
        revisions: z.array(
          z.object({ id: z.string(), revision: z.number().int() })
        ),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.statements.history(
        config.organizationId,
        auth.projectId,
        args.id
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data
          .map(
            (rev) =>
              `r${rev.revision} (${rev.id})${rev.note ? `: ${rev.note}` : ''}`
          )
          .join('\n') || 'No revisions.',
        { revisions: result.data }
      )
    })
  )

  server.registerTool(
    'statement.create',
    {
      description:
        'Create a statement on a Software Entity. Agents propose and observe; only a signed-in person sets agreed or rejected.',
      inputSchema: softwareStatementInputSchema.extend({ projectId }),
      outputSchema: z.object({
        statement: z.object({
          id: z.string(),
          key: z.string(),
          revision: z.number().int(),
        }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, ...input } = args
      void _targetProject
      const result = await client.knowledge.statements.create(
        config.organizationId,
        auth.projectId,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.title} (r${result.data.revision})`,
        { statement: result.data }
      )
    })
  )

  server.registerTool(
    'statement.update',
    {
      description:
        'Update a statement with optimistic revision locking. Changing text writes a revision and clears reviewed.',
      inputSchema: softwareStatementPatchSchema.extend({ projectId, id }),
      outputSchema: z.object({
        statement: z.object({
          id: z.string(),
          revision: z.number().int(),
        }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, id: targetId, ...patch } = args
      void _targetProject
      const result = await client.knowledge.statements.update(
        config.organizationId,
        auth.projectId,
        targetId,
        patch
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.title} (r${result.data.revision})`,
        { statement: result.data }
      )
    })
  )

  // -- Examples ---------------------------------------------------------------

  server.registerTool(
    'example.list',
    {
      description:
        'List concrete Given/When/Then examples for a Project, entity or statement.',
      inputSchema: z.strictObject({
        projectId,
        entity: entityRef.optional().describe('Software Entity filter.'),
        statement: id.optional().describe('Statement ID filter.'),
        limit,
        startingAfter,
      }),
      outputSchema: z.object({
        examples: z.array(z.object({ id: z.string(), title: z.string() })),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.examples.list(
        config.organizationId,
        auth.projectId,
        {
          entity: args.entity,
          statement: args.statement,
          limit: args.limit,
          starting_after: args.startingAfter,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `${row.id} ${row.title} (${row.confirmedAt ? 'confirmed' : 'unconfirmed'}): Given ${row.given} / When ${row.when} / Then ${row.then}`
          )
          .join('\n') || 'No examples.',
        { examples: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'example.get',
    {
      description:
        'Read one concrete Given/When/Then example and its structured input and expected output.',
      inputSchema: z.strictObject({ projectId, id }),
      outputSchema: z.object({
        example: z.object({ id: z.string(), title: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.examples.retrieve(
        config.organizationId,
        auth.projectId,
        args.id
      )
      if (result.error) return toolError(result.error)
      const row = result.data
      return toolSuccess(
        `${row.id} ${row.title}\nGiven: ${row.given}\nWhen: ${row.when}\nThen: ${row.then}`,
        { example: row }
      )
    })
  )

  server.registerTool(
    'example.create',
    {
      description:
        'Create a concrete Given/When/Then example on a Software Entity or statement.',
      inputSchema: softwareExampleInputSchema.extend({ projectId }),
      outputSchema: z.object({
        example: z.object({ id: z.string(), revision: z.number().int() }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, ...input } = args
      void _targetProject
      const result = await client.knowledge.examples.create(
        config.organizationId,
        auth.projectId,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.title} (r${result.data.revision})`,
        { example: result.data }
      )
    })
  )

  server.registerTool(
    'example.update',
    {
      description:
        'Update a concrete example with optimistic revision locking. Only a signed-in person sets confirmed.',
      inputSchema: softwareExamplePatchSchema.extend({ projectId, id }),
      outputSchema: z.object({
        example: z.object({ id: z.string(), revision: z.number().int() }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, id: targetId, ...patch } = args
      void _targetProject
      const result = await client.knowledge.examples.update(
        config.organizationId,
        auth.projectId,
        targetId,
        patch
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.title} (r${result.data.revision})`,
        { example: result.data }
      )
    })
  )

  // -- Settings ---------------------------------------------------------------

  server.registerTool(
    'setting.list',
    {
      description:
        'List setting definitions in a Project (definitions only, never customer values).',
      inputSchema: z.strictObject({ projectId, limit, startingAfter }),
      outputSchema: z.object({
        settings: z.array(
          z.object({ id: z.string(), entityId: z.string(), valueType: z.string() })
        ),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.settings.list(
        config.organizationId,
        auth.projectId,
        { limit: args.limit, starting_after: args.startingAfter }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `${row.id} entity=${row.entityId} (${row.scope}, ${row.valueType}, effect=${row.effectOnExisting})`
          )
          .join('\n') || 'No settings.',
        { settings: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'setting.get',
    {
      description: 'Read the setting definition for one setting entity.',
      inputSchema: z.strictObject({ projectId, entityRef }),
      outputSchema: z.object({
        setting: z.object({ id: z.string(), entityId: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.settings.retrieve(
        config.organizationId,
        auth.projectId,
        args.entityRef
      )
      if (result.error) return toolError(result.error)
      const row = result.data
      return toolSuccess(
        `${row.id} entity=${row.entityId} (${row.scope}, ${row.valueType}, effect=${row.effectOnExisting})`,
        { setting: row }
      )
    })
  )

  server.registerTool(
    'setting.update',
    {
      description:
        'Create or replace the setting definition on a Software Entity of kind setting.',
      inputSchema: softwareSettingInputSchema.extend({ projectId }),
      outputSchema: z.object({
        setting: z.object({ id: z.string(), revision: z.number().int() }),
      }),
      annotations: upsert,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, ...input } = args
      void _targetProject
      const result = await client.knowledge.settings.upsert(
        config.organizationId,
        auth.projectId,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} entity=${result.data.entityId} (r${result.data.revision})`,
        { setting: result.data }
      )
    })
  )

  // -- Lifecycles -------------------------------------------------------------

  server.registerTool(
    'lifecycle.list',
    {
      description:
        'List lifecycle state and transition definitions across Software Entities in a Project.',
      inputSchema: z.strictObject({ projectId, limit, startingAfter }),
      outputSchema: z.object({
        lifecycles: z.array(z.object({ entityId: z.string() })),
        hasMore: z.boolean(),
        nextCursor: z.string().optional(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.lifecycles.list(
        config.organizationId,
        auth.projectId,
        { limit: args.limit, starting_after: args.startingAfter }
      )
      if (result.error) return toolError(result.error)
      const nextCursor = result.data.has_more
        ? result.data.data.at(-1)?.entityId
        : undefined
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `entity=${row.entityId}: ${row.states.length} states, ${row.transitions.length} transitions`
          )
          .join('\n') || 'No lifecycles.',
        {
          lifecycles: result.data.data,
          hasMore: result.data.has_more,
          ...(nextCursor ? { nextCursor } : {}),
        }
      )
    })
  )

  server.registerTool(
    'lifecycle.get',
    {
      description:
        'Read the states and transitions of one lifecycle Software Entity.',
      inputSchema: z.strictObject({ projectId, entityRef }),
      outputSchema: z.object({
        lifecycle: z.object({ entityId: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.lifecycles.retrieve(
        config.organizationId,
        auth.projectId,
        args.entityRef
      )
      if (result.error) return toolError(result.error)
      const row = result.data
      return toolSuccess(
        `entity=${row.entityId}\nStates: ${row.states.map((s) => s.key).join(', ')}\nTransitions: ${row.transitions.map((t) => `${t.from}->${t.to} (${t.trigger})`).join('; ') || 'none'}`,
        { lifecycle: row }
      )
    })
  )

  server.registerTool(
    'lifecycle.update',
    {
      description:
        'Replace the states and transitions of one Software Entity of kind lifecycle.',
      inputSchema: lifecycleDefinitionInputSchema.extend({ projectId }),
      outputSchema: z.object({
        lifecycle: z.object({ entityId: z.string() }),
      }),
      annotations: upsert,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, ...input } = args
      void _targetProject
      const result = await client.knowledge.lifecycles.replace(
        config.organizationId,
        auth.projectId,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `entity=${result.data.entityId} (${result.data.states.length} states, ${result.data.transitions.length} transitions)`,
        { lifecycle: result.data }
      )
    })
  )

  // -- Glossary terms ---------------------------------------------------------

  server.registerTool(
    'glossary_term.list',
    {
      description:
        'List shared or project glossary terms in the organization, hiding terms of private projects the caller cannot read.',
      inputSchema: z.strictObject({
        project: projectId
          .optional()
          .describe('Include terms for this Project plus shared terms.'),
        shared: z
          .boolean()
          .optional()
          .describe('When true, return only shared organization terms.'),
        status: glossaryStatusSchema.optional().describe('Term status filter.'),
        q: z.string().trim().min(1).max(160).optional().describe('Text query.'),
        limit,
        startingAfter,
      }),
      outputSchema: z.object({
        terms: z.array(
          z.object({ id: z.string(), term: z.string(), status: z.string() })
        ),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      let targetProject: string | null | undefined = args.project
      if (args.project) {
        const auth = await authorizeProjectRef(
          client,
          config,
          args.project,
          'software.read',
          'read'
        )
        if (auth.error) return auth.error
        targetProject = auth.projectId
      } else {
        const denied = requireReadCapability(config, 'software.read')
        if (denied) return denied
        if (!args.shared && effectiveAuthorityRole(config) !== 'orchestrator') {
          return toolError({
            code: 'auth/forbidden-capability',
            message:
              'Listing all organization glossary terms requires orchestrator authority; pass project or shared: true.',
          })
        }
      }
      const result = await client.knowledge.glossaryTerms.list(
        config.organizationId,
        {
          project: targetProject ?? undefined,
          shared: args.shared,
          status: args.status,
          q: args.q,
          limit: args.limit,
          starting_after: args.startingAfter,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `${row.id} ${row.term} [${row.status}]: ${row.definition.slice(0, 160)}${row.avoid.length ? ` (avoid: ${row.avoid.join(', ')})` : ''}`
          )
          .join('\n') || 'No glossary terms.',
        { terms: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'glossary_term.get',
    {
      description:
        'Read one glossary term, its plain-language definition, avoided words and revision metadata.',
      inputSchema: z.strictObject({ id }),
      outputSchema: z.object({
        term: z.object({ id: z.string(), term: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const denied = requireReadCapability(config, 'software.read')
      if (denied) return denied
      const result = await client.knowledge.glossaryTerms.retrieve(
        config.organizationId,
        args.id
      )
      if (result.error) {
        if (result.error.code === 'projects/glossary-term-not-found')
          return hiddenGlossaryTermError()
        return toolError(result.error)
      }
      const row = result.data
      if (row.projectId) {
        const projectDenied = requireReadCapability(config, 'software.read', {
          projectId: row.projectId,
        })
        // Return the same not-found error as a missing ID to avoid a 404-vs-403 existence oracle.
        if (projectDenied) return hiddenGlossaryTermError()
      }
      return toolSuccess(
        `${row.id} ${row.term} [${row.status}] (r${row.revision})\n${row.definition}`,
        { term: row }
      )
    })
  )

  server.registerTool(
    'glossary_term.create',
    {
      description:
        'Create a glossary term. Omit project for a shared term (orchestrator only). Only a signed-in person sets agreed.',
      inputSchema: glossaryTermInputSchema,
      outputSchema: z.object({
        term: z.object({
          id: z.string(),
          term: z.string(),
          revision: z.number().int(),
        }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      let targetProject: string | null | undefined = args.project
      if (args.project) {
        const auth = await authorizeProjectRef(
          client,
          config,
          args.project,
          'software_change.propose',
          'write'
        )
        if (auth.error) return auth.error
        targetProject = auth.projectId
      } else {
        const baseDenied = requireWriteCapability(
          config,
          'software_change.propose'
        )
        if (baseDenied) return baseDenied
        if (requireWriteCapability(config, 'software.manage')) {
          return toolError({
            code: 'auth/forbidden-capability',
            message:
              'Shared glossary terms require project scope; provide project for your granted project.',
          })
        }
      }
      const result = await client.knowledge.glossaryTerms.create(
        config.organizationId,
        { ...args, ...(targetProject ? { project: targetProject } : {}) }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.term} (r${result.data.revision})`,
        { term: result.data }
      )
    })
  )

  server.registerTool(
    'glossary_term.update',
    {
      description:
        'Update a manual glossary term with optimistic revision locking. Git-owned terms must be edited in Git.',
      inputSchema: glossaryTermPatchSchema.extend({ id }),
      outputSchema: z.object({
        term: z.object({ id: z.string(), revision: z.number().int() }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const proposeCheck = requireToolCapability(
        config,
        'software_change.propose',
        'write'
      )
      const manageCheck = requireToolCapability(
        config,
        'software.manage',
        'write'
      )
      if (proposeCheck && manageCheck) return proposeCheck
      const existing = await client.knowledge.glossaryTerms.retrieve(
        config.organizationId,
        args.id
      )
      if (existing.error) {
        if (existing.error.code === 'projects/glossary-term-not-found')
          return hiddenGlossaryTermError()
        return toolError(existing.error)
      }
      if (existing.data.projectId) {
        const projectDenied = requireWriteCapability(
          config,
          'software_change.propose',
          { projectId: existing.data.projectId }
        )
        // Return the same not-found error as a missing ID to avoid a 404-vs-403 existence oracle.
        if (projectDenied) return hiddenGlossaryTermError()
      } else {
        const sharedDenied = requireWriteCapability(config, 'software.manage')
        if (sharedDenied) return sharedDenied
      }
      const { id: targetId, ...patch } = args
      const result = await client.knowledge.glossaryTerms.update(
        config.organizationId,
        targetId,
        patch
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} ${result.data.term} (r${result.data.revision})`,
        { term: result.data }
      )
    })
  )

  // -- Behaviour changes ------------------------------------------------------

  server.registerTool(
    'behaviour_change.list',
    {
      description:
        'List plain-language behaviour changes in a Project, filtered by entity, category or needsReview.',
      inputSchema: z.strictObject({
        projectId,
        entity: entityRef.optional().describe('Software Entity filter.'),
        category: behaviourCategorySchema
          .optional()
          .describe('Change category filter.'),
        needsReview: z
          .boolean()
          .optional()
          .describe('Filter by review queue membership.'),
        limit,
        startingAfter,
      }),
      outputSchema: z.object({
        changes: z.array(
          z.object({ id: z.string(), category: z.string(), summary: z.string() })
        ),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.behaviourChanges.list(
        config.organizationId,
        auth.projectId,
        {
          entity: args.entity,
          category: args.category,
          needs_review: args.needsReview,
          limit: args.limit,
          starting_after: args.startingAfter,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (row) =>
              `${row.id} [${row.category}, ${row.risk}] ${row.summary} (${row.reviewedAt ? 'reviewed' : row.needsReview ? 'needs review' : 'unreviewed'})`
          )
          .join('\n') || 'No behaviour changes.',
        { changes: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'behaviour_change.get',
    {
      description:
        'Read one plain-language behaviour change record, including before/after state and review status.',
      inputSchema: z.strictObject({ projectId, id }),
      outputSchema: z.object({
        change: z.object({ id: z.string(), summary: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software.read',
        'read'
      )
      if (auth.error) return auth.error
      const result = await client.knowledge.behaviourChanges.retrieve(
        config.organizationId,
        auth.projectId,
        args.id
      )
      if (result.error) return toolError(result.error)
      const row = result.data
      return toolSuccess(
        `${row.id} [${row.category}, ${row.risk}] ${row.summary}`,
        { change: row }
      )
    })
  )

  server.registerTool(
    'behaviour_change.create',
    {
      description: 'Record a plain-language behaviour change for a Project.',
      inputSchema: behaviourChangeInputSchema.extend({ projectId }),
      outputSchema: z.object({
        change: z.object({ id: z.string(), category: z.string() }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, ...input } = args
      void _targetProject
      const result = await client.knowledge.behaviourChanges.create(
        config.organizationId,
        auth.projectId,
        input
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} [${result.data.category}] ${result.data.summary}`,
        { change: result.data }
      )
    })
  )

  server.registerTool(
    'behaviour_change.update',
    {
      description:
        'Update a behaviour change record. Only a signed-in person sets reviewed or surprised.',
      inputSchema: behaviourChangePatchSchema.extend({ projectId, id }),
      outputSchema: z.object({
        change: z.object({ id: z.string() }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'software_change.propose',
        'write'
      )
      if (auth.error) return auth.error
      const { projectId: _targetProject, id: targetId, ...patch } = args
      void _targetProject
      const result = await client.knowledge.behaviourChanges.update(
        config.organizationId,
        auth.projectId,
        targetId,
        patch
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} [${result.data.category}] ${result.data.summary}`,
        { change: result.data }
      )
    })
  )

  // -- Knowledge sources ------------------------------------------------------

  server.registerTool(
    'knowledge_source.list',
    {
      description:
        'List repository files tracked as ADR or glossary knowledge sources.',
      inputSchema: z.strictObject({
        kind: knowledgeSourceKindSchema.optional().describe('Source kind filter.'),
        state: knowledgeSourceStateSchema
          .optional()
          .describe('Sync state filter.'),
        repository: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('Repository ID filter.'),
        limit,
        startingAfter,
      }),
      outputSchema: z.object({
        sources: z.array(
          z.object({ id: z.string(), path: z.string(), state: z.string() })
        ),
        hasMore: z.boolean(),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      if (effectiveAuthorityRole(config) !== 'orchestrator') {
        return toolError({
          code: 'auth/forbidden-capability',
          message:
            "role may not call 'knowledge_source.list' (orchestrator authority required)",
        })
      }
      const denied = requireReadCapability(config, 'software.manage')
      if (denied) return denied
      const grantRepos = await grantedRepositoryIds(client, config)
      if (grantRepos.error) return grantRepos.error
      if (
        grantRepos.repositoryIds &&
        args.repository &&
        !grantRepos.repositoryIds.has(args.repository)
      ) {
        return toolError({
          code: 'auth/forbidden-capability',
          message: 'Repository is outside the granted project.',
        })
      }
      const result = await client.knowledge.knowledgeSources.list(
        config.organizationId,
        {
          kind: args.kind,
          state: args.state,
          repository: args.repository,
          limit: args.limit,
          starting_after: args.startingAfter,
        }
      )
      if (result.error) return toolError(result.error)
      const visible = grantRepos.repositoryIds
        ? result.data.data.filter((row) =>
            grantRepos.repositoryIds!.has(row.repositoryId)
          )
        : result.data.data
      return toolSuccess(
        visible
          .map((row) => `${row.id} [${row.kind}, ${row.state}] ${row.path}`)
          .join('\n') || 'No knowledge sources.',
        { sources: visible, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'knowledge_source.get',
    {
      description: 'Read one tracked repository knowledge source.',
      inputSchema: z.strictObject({ id }),
      outputSchema: z.object({
        source: z.object({ id: z.string(), path: z.string() }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      if (effectiveAuthorityRole(config) !== 'orchestrator') {
        return toolError({
          code: 'auth/forbidden-capability',
          message:
            "role may not call 'knowledge_source.get' (orchestrator authority required)",
        })
      }
      const denied = requireReadCapability(config, 'software.manage')
      if (denied) return denied
      const grantRepos = await grantedRepositoryIds(client, config)
      if (grantRepos.error) return grantRepos.error
      const result = await client.knowledge.knowledgeSources.retrieve(
        config.organizationId,
        args.id
      )
      if (result.error) {
        if (result.error.code === 'projects/knowledge-source-not-found')
          return hiddenKnowledgeSourceError()
        return toolError(result.error)
      }
      const row = result.data
      if (
        grantRepos.repositoryIds &&
        !grantRepos.repositoryIds.has(row.repositoryId)
      ) {
        return hiddenKnowledgeSourceError()
      }
      return toolSuccess(
        `${row.id} [${row.kind}, ${row.state}] ${row.path} (${row.contentHash})`,
        { source: row }
      )
    })
  )

  server.registerTool(
    'knowledge_source.update',
    {
      description:
        'Create or refresh a repository knowledge source for an ADR or glossary file.',
      inputSchema: knowledgeSourceInputSchema,
      outputSchema: z.object({
        source: z.object({
          id: z.string(),
          path: z.string(),
          state: z.string(),
        }),
      }),
      annotations: upsert,
    },
    withToolErrorBoundary(async (args) => {
      if (effectiveAuthorityRole(config) !== 'orchestrator') {
        return toolError({
          code: 'auth/forbidden-capability',
          message:
            "role may not call 'knowledge_source.update' (orchestrator authority required)",
        })
      }
      const denied = requireWriteCapability(config, 'software.manage')
      if (denied) return denied
      const grantRepos = await grantedRepositoryIds(client, config)
      if (grantRepos.error) return grantRepos.error
      if (
        grantRepos.repositoryIds &&
        !grantRepos.repositoryIds.has(args.repositoryId)
      ) {
        return toolError({
          code: 'auth/forbidden-capability',
          message: 'Repository is outside the granted project.',
        })
      }
      const result = await client.knowledge.knowledgeSources.upsert(
        config.organizationId,
        args
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.id} [${result.data.kind}, ${result.data.state}] ${result.data.path}`,
        { source: result.data }
      )
    })
  )
}
