import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

export function registerReconciliationCandidateTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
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
      const issues = input.issue
        ? await client.issues
            .retrieve(config.organizationId, input.issue)
            .then((result) => ({
              data: result.data ? { data: [result.data] } : null,
              error: result.error,
            }))
        : await client.issues.list(config.organizationId, {
            project: project.data.id,
            milestoneId: input.milestone,
            limit: input.limit,
          })
      if (issues.error) return toolError(issues.error)
      const candidates = []
      for (const issue of issues.data?.data ?? []) {
        if (issue.projectId !== project.data.id) continue
        const [runs, links] = await Promise.all([
          client.delivery.runs.list(config.organizationId, issue.id),
          client.developmentLinks.list(config.organizationId, issue.id),
        ])
        if (runs.error) return toolError(runs.error)
        if (links.error) return toolError(links.error)
        const run = runs.data.data[0]
        candidates.push({
          issue: {
            id: issue.id,
            identifier: issue.identifier,
            title: issue.title,
          },
          run: run
            ? { id: run.id, number: run.number, status: run.status }
            : null,
          milestone: issue.milestone?.id
            ? { id: issue.milestone?.id, name: issue.milestone!.name }
            : null,
          matchingEvidence: [
            ...(run?.workingBranch ? [{ kind: 'branch', value: run.workingBranch }] : []),
            ...links.data.data.filter(link => ['pull-request', 'commit', 'branch'].includes(link.kind)).slice(0, 10).map(link => ({ kind: link.kind, value: link.url })),
          ],
          suggestedAction: 'inspect' as const,
        })
      }
      return toolSuccess(JSON.stringify({ candidates }), { candidates })
    })
  )
}
