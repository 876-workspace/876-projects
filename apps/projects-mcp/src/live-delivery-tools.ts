import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import { activeDeliveryScopeListSchema } from '@876/projects/contracts'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

export function registerLiveDeliveryTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'delivery_live_scopes_list',
    {
      description:
        'Read canonical delivery scope projection. Presence is observed, not inferred from Run status. Optional attention includes stale nonterminal work; no mutations.',
      annotations: read,
      inputSchema: z.object({
        projectId: z
          .string()
          .optional()
          .describe(
            'Known Project database ID; omit for permitted organization scopes.'
          ),
        includeAttention: z
          .boolean()
          .default(false)
          .describe(
            'Include stale nonterminal work in the read-only projection.'
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(25)
          .default(10)
          .describe('Maximum scope count, between one and 25.'),
      }),
      outputSchema: activeDeliveryScopeListSchema,
    },
    withToolErrorBoundary(async (input) => {
      const result = await client.delivery.active.scopes(
        config.organizationId,
        { ...input, liveDelivery: true }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(JSON.stringify(result.data), result.data)
    })
  )
  server.registerTool(
    'development_reconciliation_candidates',
    {
      description:
        'Bounded metadata-only related delivery candidates. Read-only: suggested actions never complete or reset work from silence. Specify a known Issue or Milestone; no project-wide scans.',
      annotations: read,
      inputSchema: z
        .object({
          project: z
            .string()
            .min(1)
            .describe('Known owning Project ID or key.'),
          issue: z
            .string()
            .optional()
            .describe('Known related Issue ID or identifier.'),
          milestone: z
            .string()
            .optional()
            .describe(
              'Known related Milestone ID; required when Issue is absent.'
            ),
          limit: z
            .number()
            .int()
            .min(1)
            .max(10)
            .default(10)
            .describe('Maximum metadata candidates, at most ten.'),
        })
        .refine((input) => Boolean(input.issue || input.milestone), {
          message: 'A related Issue or Milestone is required.',
        }),
      outputSchema: z.object({
        candidates: z.array(
          z.object({
            issue: z.object({
              id: z.string(),
              identifier: z.string(),
              title: z.string(),
            }),
            run: z
              .object({
                id: z.string(),
                number: z.number(),
                status: z.string(),
              })
              .nullable(),
            milestone: z
              .object({ id: z.string(), name: z.string() })
              .nullable(),
            presence: z.object({
              state: z.string(),
              basis: z.string(),
              lastObservedAt: z.number().nullable(),
            }),
            matchingEvidence: z.array(
              z.object({ kind: z.string(), value: z.string() })
            ),
            suggestedAction: z.enum([
              'reuse',
              'resume',
              'inspect',
              'reconcile-completion',
              'none',
            ]),
          })
        ),
      }),
    },
    withToolErrorBoundary(async (input) => {
      const project = await client.projects.retrieve(
        config.organizationId,
        input.project
      )
      if (project.error) return toolError(project.error)
      const result = await client.delivery.active.list(config.organizationId, {
        projectId: project.data.id,
        issue: input.issue,
        milestoneId: input.milestone,
        limit: input.limit,
      })
      if (result.error) return toolError(result.error)
      const candidates = result.data.data
        .filter((work) =>
          input.issue
            ? work.issue.id === input.issue ||
              work.issue.identifier === input.issue
            : work.milestone?.id === input.milestone
        )
        .slice(0, input.limit)
        .map((work) => ({
          issue: {
            id: work.issue.id,
            identifier: work.issue.identifier,
            title: work.issue.title,
          },
          run: work.run
            ? {
                id: work.run.id,
                number: work.run.number,
                status: work.run.status,
              }
            : null,
          milestone: work.milestone
            ? { id: work.milestone.id, name: work.milestone.name }
            : null,
          presence: {
            state: work.presence?.state ?? 'offline',
            basis: work.presence?.basis ?? 'none',
            lastObservedAt: work.presence?.lastActivityAt ?? null,
          },
          matchingEvidence: [
            ...(work.branch ? [{ kind: 'branch', value: work.branch }] : []),
            ...work.developmentLinks
              .filter((link) =>
                ['pull-request', 'commit', 'branch'].includes(link.kind)
              )
              .map((link) => ({ kind: link.kind, value: link.url })),
            ...work.softwareEntities.map((entity) => ({
              kind: 'software-entity',
              value: entity.id,
            })),
          ],
          // Completion requires report/verification evidence not present in this compact read.
          suggestedAction: work.presence?.state === 'live' ? 'none' : 'inspect',
        }))
      return toolSuccess(JSON.stringify({ candidates }), { candidates })
    })
  )
}
