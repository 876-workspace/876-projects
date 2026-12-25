import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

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
    'development_reconciliation_candidate.list',
    {
      description:
        'Bounded metadata-only related run candidates. Read-only: suggested actions never complete or reset work from silence. Specify a known Issue or Goal; no project-wide scans.',
      annotations: read,
      inputSchema: z
        .strictObject({
          project: z
            .string()
            .min(1)
            .describe('Known owning Project ID or key.'),
          issue: z
            .string()
            .optional()
            .describe('Known related Issue ID or identifier.'),
          goal: z
            .string()
            .optional()
            .describe('Known related Goal ID; required when Issue is absent.'),
          limit: z
            .number()
            .int()
            .min(1)
            .max(10)
            .default(10)
            .describe('Maximum metadata candidates, at most ten.'),
        })
        .refine((input) => Boolean(input.issue || input.goal), {
          message: 'A related Issue or Goal is required.',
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
            goal: z.object({ id: z.string(), name: z.string() }).nullable(),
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
            goalId: input.goal,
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
          goal: issue.goal?.id
            ? { id: issue.goal?.id, name: issue.goal!.name }
            : null,
          matchingEvidence: [
            ...(run?.workingBranch
              ? [{ kind: 'branch', value: run.workingBranch }]
              : []),
            ...links.data.data
              .filter((link) =>
                ['pull-request', 'commit', 'branch'].includes(link.kind)
              )
              .slice(0, 10)
              .map((link) => ({ kind: link.kind, value: link.url })),
          ],
          suggestedAction: 'inspect' as const,
        })
      }
      return toolSuccess(JSON.stringify({ candidates }), { candidates })
    })
  )
}
