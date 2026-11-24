import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { softwareKindLabel } from '@876/projects/software-vocabulary'
import { termLabel } from '@876/projects/vocabulary'
import {
  softwareBindingInputSchema,
  softwareEntityInputSchema,
  softwareEntityKindSchema,
  softwareRelationInputSchema,
  softwareSeedInputSchema,
  softwareWorkLinkInputSchema,
  softwareReconcileInputSchema,
  softwareReconcileResultSchema,
} from '@876/projects/contracts'

import { hasWriteScope, type Config } from './config.js'
import { requireWriteCapability } from './authorization.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { authorizeProjectRef } from './knowledge-tools.js'

const projectId = z
  .string()
  .trim()
  .min(1)
  .describe('Existing Project ID or key.')
const entityRef = z
  .string()
  .trim()
  .min(1)
  .describe('Existing Software Entity ID or key.')
const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

export function registerSoftwareTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'software_entity.list',
    {
      description:
        'Find durable software concepts in one Project by name, kind, parent, or touched path. Search before creating; never scan unrelated repository areas.',
      inputSchema: z.strictObject({
        projectId,
        q: z.string().max(160).optional().describe('Name or alias query.'),
        kind: softwareEntityKindSchema
          .optional()
          .describe('Entity kind filter.'),
        parent: entityRef.optional().describe('Parent Entity filter.'),
        path: z
          .string()
          .max(1024)
          .optional()
          .describe('Repository-root path filter.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Page size, up to 50.'),
        startingAfter: entityRef
          .optional()
          .describe('Pagination cursor from a previous page.'),
      }),
      outputSchema: z.object({
        entities: z.array(
          z.object({ id: z.string(), key: z.string(), name: z.string() })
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
      const result = await client.software.list(
        config.organizationId,
        auth.projectId,
        args
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        result.data.data
          .map(
            (entity) =>
              `${entity.id} ${softwareKindLabel(entity.kind)}: ${entity.name} — ${(entity.summary ?? '').slice(0, 200)}`
          )
          .join('\n') || 'No entities.',
        { entities: result.data.data, hasMore: result.data.has_more }
      )
    })
  )

  server.registerTool(
    'software_entity.get',
    {
      description:
        'Read one Software Entity, its typed relationships, work links and source bindings with freshness. Prose remains in its linked documentation page.',
      inputSchema: z.strictObject({ projectId, entityRef }),
      outputSchema: z.object({
        detail: z.object({ entity: z.object({ id: z.string() }) }),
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
      const result = await client.software.detail(
        config.organizationId,
        auth.projectId,
        args.entityRef
      )
      if (result.error) return toolError(result.error)
      const value = result.data
      return toolSuccess(
        `${value.entity.name}\n${value.entity.summary ?? ''}\n${value.bindings.map((link) => `${link.role}: ${link.binding.locator} [${link.freshness}]`).join('\n')}`,
        { detail: value }
      )
    })
  )

  server.registerTool(
    'context.docs',
    {
      description:
        'Bounded software context for a touched path or concept. Returns relevant entity summaries and entry points without a repository dump.',
      inputSchema: z
        .strictObject({
          projectId,
          q: z.string().max(160).optional().describe('Concept name or alias.'),
          path: z
            .string()
            .max(1024)
            .optional()
            .describe('Touched repository-root path.'),
        })
        .refine(
          (value) => Boolean(value.q || value.path),
          'Provide q or path.'
        ),
      outputSchema: z.object({
        entities: z.array(
          z.object({ id: z.string(), key: z.string(), name: z.string() })
        ),
        terms: z
          .array(
            z.object({
              id: z.string(),
              term: z.string(),
              definition: z.string(),
            })
          )
          .optional(),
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
      const result = await client.software.list(
        config.organizationId,
        auth.projectId,
        { q: args.q, path: args.path, limit: 5 }
      )
      if (result.error) return toolError(result.error)
      const warnings: string[] = []
      const [entities, termsResult] = await Promise.all([
        Promise.all(
          result.data.data.slice(0, 3).map(async (entity) => {
            const [detail, rulesResult] = await Promise.all([
              client.software.detail(
                config.organizationId,
                auth.projectId,
                entity.id
              ),
              client.knowledge.statements.list(
                config.organizationId,
                auth.projectId,
                {
                  entity: entity.id,
                  intent: 'agreed',
                  limit: 5,
                }
              ),
            ])
            if (rulesResult.error) {
              warnings.push(
                `Warning: could not load agreed rules for ${entity.name}: ${rulesResult.error.message}`
              )
            }
            const agreedRules =
              !rulesResult.error && rulesResult.data
                ? rulesResult.data.data.slice(0, 5).map((rule) => ({
                    id: rule.id,
                    key: rule.key,
                    kind: rule.kind,
                    title: rule.title.slice(0, 120),
                    statement: rule.statement.slice(0, 200),
                    verified: rule.facts.verified,
                  }))
                : []
            if (detail.error)
              return {
                id: entity.id,
                key: entity.key,
                name: entity.name,
                kind: entity.kind,
                summary: entity.summary,
                verificationState: entity.verificationState,
                docPageId: entity.docPageId,
                parentEntityId: entity.parentEntityId,
                bindings: [],
                relations: [],
                recentRuns: [],
                agreedRules,
              }
            return {
              id: entity.id,
              key: entity.key,
              name: entity.name,
              kind: entity.kind,
              summary: entity.summary?.slice(0, 400) ?? null,
              verificationState: entity.verificationState,
              docPageId: entity.docPageId,
              parentEntityId: entity.parentEntityId,
              bindings: detail.data.bindings.slice(0, 8).map((binding) => ({
                kind: binding.binding.kind,
                locator: binding.binding.locator.slice(0, 160),
                symbolName: binding.binding.symbolName?.slice(0, 80) ?? null,
                role: binding.role,
                freshness: binding.freshness,
                observedRevision: binding.observedRevision,
              })),
              relations: detail.data.relations.slice(0, 8).map((relation) => ({
                type: relation.type,
                fromEntityId: relation.fromEntityId,
                toEntityId: relation.toEntityId,
                otherProject: relation.otherProject,
              })),
              recentRuns: detail.data.links
                .filter((link) => link.subjectType === 'run')
                .slice(0, 5)
                .map((link) => link.subjectId),
              agreedRules,
            }
          })
        ),
        client.knowledge.glossaryTerms.list(config.organizationId, {
          project: auth.projectId,
          status: 'agreed',
          limit: 8,
        }),
      ])
      if (termsResult.error) {
        warnings.push(
          `Warning: could not load glossary terms: ${termsResult.error.message}`
        )
      }
      const terms =
        !termsResult.error && termsResult.data
          ? termsResult.data.data.slice(0, 8).map((term) => ({
              id: term.id,
              term: term.term,
              definition: term.definition.slice(0, 140),
              avoid: term.avoid.slice(0, 5),
            }))
          : []
      const entityBlocks = entities.map((entity) => {
        const lines = [
          `${entity.name} (${softwareKindLabel(entity.kind)}, ${entity.verificationState}): ${entity.summary ?? ''}`,
          `Documentation: ${entity.docPageId ?? 'none'}; parent: ${entity.parentEntityId ?? 'none'}`,
          `Entry points: ${entity.bindings.map((binding) => `${binding.locator} [${binding.freshness}]`).join(', ') || 'none'}`,
          `Recent ${termLabel('run', { plural: true })}: ${entity.recentRuns.join(', ') || 'none'}`,
        ]
        if (entity.agreedRules.length > 0) {
          lines.push(
            `Agreed rules: ${entity.agreedRules
              .map(
                (rule) =>
                  `${rule.title}: ${rule.statement}${rule.verified ? ' [verified]' : ''}`
              )
              .join('; ')}`
          )
        }
        return lines.join('\n')
      })
      const termsBlock =
        terms.length > 0
          ? `Glossary terms: ${terms
              .map(
                (term) =>
                  `${term.term}: ${term.definition}${term.avoid.length ? ` (avoid: ${term.avoid.join(', ')})` : ''}`
              )
              .join('; ')}`
          : ''
      const warningsBlock = warnings.join('\n')
      const text =
        [...entityBlocks, termsBlock, warningsBlock]
          .filter(Boolean)
          .join('\n\n') || 'No known software context.'
      return toolSuccess(text.slice(0, 6000), {
        entities,
        ...(terms.length > 0 ? { terms } : {}),
      })
    })
  )

  server.registerTool(
    'software_entity.update',
    {
      description:
        'Create a proposed Software Entity stub or update an existing concept by key and expected revision. A stub needs a human name, kind, purpose and entry point.',
      inputSchema: z.strictObject({
        projectId,
        entity: softwareEntityInputSchema.describe(
          'Software Entity fields and expected revision for updates.'
        ),
        relations: z
          .array(softwareRelationInputSchema)
          .max(20)
          .optional()
          .describe('Typed relations to existing entities.'),
        bindings: z
          .array(softwareBindingInputSchema)
          .max(20)
          .optional()
          .describe('Meaningful source bindings.'),
        links: z
          .array(softwareWorkLinkInputSchema)
          .max(20)
          .optional()
          .describe('Existing work or document links.'),
      }),
      outputSchema: z.object({
        entity: z.object({
          id: z.string(),
          key: z.string(),
          revision: z.number(),
        }),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      // Canonical shared knowledge: orchestrator-only. Workers report
      // findings through execution reports and proposals instead.
      const softwareAuthz = requireWriteCapability(config, 'software.manage')
      if (softwareAuthz) return softwareAuthz
      const result = await client.software.upsert(
        config.organizationId,
        args.projectId,
        args.entity
      )
      if (result.error) return toolError(result.error)
      const entity = result.data
      for (const relation of args.relations ?? []) {
        const linked = await client.software.relate(
          config.organizationId,
          args.projectId,
          entity.id,
          relation
        )
        if (linked.error) return toolError(linked.error)
      }
      for (const binding of args.bindings ?? []) {
        const linked = await client.software.bind(
          config.organizationId,
          args.projectId,
          entity.id,
          binding
        )
        if (linked.error) return toolError(linked.error)
      }
      for (const link of args.links ?? []) {
        const linked = await client.software.link(
          config.organizationId,
          args.projectId,
          entity.id,
          link
        )
        if (linked.error) return toolError(linked.error)
      }
      return toolSuccess(
        `${entity.id} ${entity.name} revision ${entity.revision}`,
        { entity }
      )
    })
  )

  server.registerTool(
    'software.structural_seed',
    {
      description:
        'Seed the structural software map: create the application anchor plus one proposed stub per app/package/service root with root source bindings. Idempotent; re-running reports existing stubs without overwriting review state.',
      inputSchema: z.strictObject({
        projectId,
        seed: softwareSeedInputSchema.describe(
          'Repository, application anchor, and up to 200 structural roots.'
        ),
      }),
      outputSchema: z.object({
        application: z.object({ id: z.string(), key: z.string() }),
        created: z.array(z.object({ id: z.string(), key: z.string() })),
        existing: z.array(z.object({ id: z.string(), key: z.string() })),
        skipped: z.array(z.object({ path: z.string(), reason: z.string() })),
        bindingsEnsured: z.number(),
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      // Canonical shared knowledge: orchestrator-only. Workers report
      // findings through execution reports and proposals instead.
      const softwareAuthz = requireWriteCapability(config, 'software.manage')
      if (softwareAuthz) return softwareAuthz
      const result = await client.software.seed(
        config.organizationId,
        args.projectId,
        args.seed
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Seeded ${result.data.created.length} stubs, ${result.data.existing.length} already present, ${result.data.bindingsEnsured} root bindings ensured.`,
        { ...result.data }
      )
    })
  )

  server.registerTool(
    'development.reconcile',
    {
      description:
        'Reconcile one Run: link touched software, record changed paths, verify reread references, resolve Docs obligations from the server-known diff, and return server-verified Docs health. Idempotent by sourceRef.',
      inputSchema: z.strictObject({
        projectId,
        input: softwareReconcileInputSchema.describe(
          'One Run reconciliation payload with a stable sourceRef.'
        ),
      }),
      outputSchema: z.object({
        reconciliation: softwareReconcileResultSchema,
      }),
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      // Input is schema-parsed by registration; authorize the declared run
      // against the grant before reconciling durable software relations.
      const reconcileAuthz = requireWriteCapability(
        config,
        'run.reconcile.self',
        { projectId: args.projectId, runId: args.input.runId }
      )
      if (reconcileAuthz) return reconcileAuthz
      const result = await client.software.reconcile(
        config.organizationId,
        args.projectId,
        softwareReconcileInputSchema.parse(args.input)
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Run ${result.data.runId}: Docs ${result.data.docsStatus}; ${result.data.staleBindings} stale bindings. ${result.data.warnings.join(' ')}`,
        { reconciliation: result.data }
      )
    })
  )

  server.registerTool(
    'change_tour.get',
    {
      description:
        'Read a concise, bounded Change Tour for the selected Run of an Issue. Uses the pinned plan revision, final report, decisions, verification and linked software context.',
      inputSchema: z.strictObject({
        projectId,
        issueRef: z
          .string()
          .min(1)
          .describe('Existing Issue ID or identifier.'),
        runId: z
          .string()
          .min(1)
          .optional()
          .describe('Explicit Run ID, otherwise latest completed Run.'),
      }),
      outputSchema: z.object({
        tour: z.object({
          issue: z.object({ identifier: z.string() }),
          run: z.object({ id: z.string() }),
        }),
      }),
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const auth = await authorizeProjectRef(
        client,
        config,
        args.projectId,
        'run.read',
        'read',
        args.runId ? { runId: args.runId } : undefined
      )
      if (auth.error) return auth.error
      const result = await client.software.changeTour(
        config.organizationId,
        auth.projectId,
        args.issueRef,
        args.runId
      )
      if (result.error) return toolError(result.error)
      const tour = result.data
      const content = [
        `${tour.issue.identifier} · Run ${tour.run.number}`,
        `What changed: ${tour.whatChanged}`,
        `Why: ${tour.why}`,
        `How it works: ${tour.howItWorksNow}`,
        `Code: ${tour.codeAreas.join(', ') || 'No change set recorded.'}`,
        `Deviations: ${tour.deviations.map((item) => item.title).join('; ') || 'None recorded.'}`,
        `Verification: ${tour.verification.map((item) => `${item.name} ${item.status}`).join('; ') || 'No checks recorded.'}`,
        ...(tour.behaviourChanges.length > 0
          ? [
              `Behaviour changes: ${tour.behaviourChanges
                .map((item) => `[${item.category}/${item.risk}] ${item.summary}`)
                .join('; ')}`,
            ]
          : []),
        ...(tour.statements.length > 0
          ? [
              `Statements: ${tour.statements
                .slice(0, 8)
                .map(
                  (item) =>
                    `${item.title} (${item.facts.agreed}/${item.facts.observed})`
                )
                .join('; ')}`,
            ]
          : []),
      ].join('\n')
      return toolSuccess(content.slice(0, 12000), { tour })
    })
  )
}
