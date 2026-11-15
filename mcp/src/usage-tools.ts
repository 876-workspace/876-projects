import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { limitStateSchema, limitProvenanceSchema } from '@876/projects'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { resolveProjectId } from './handlers.js'

export const USAGE_SUMMARY_TOOL_NAME = 'usage_summary'
export const USAGE_SUMMARY_DESCRIPTION =
  'Show token use and estimated cost, grouped by day, model, harness, project, user or Run, and the latest subscription limit readings per harness. Estimates use public model prices and are not your bill. Use it to plan how many workers to run and on which models.'

export const usageSummaryInputSchema = z.strictObject({
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe('Start date, YYYY-MM-DD.'),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('End date, YYYY-MM-DD; defaults to today.'),
  groupBy: z
    .enum(['day', 'model', 'harness', 'project', 'user', 'run'])
    .optional()
    .describe('day, model, harness, project, user or run; defaults to model.'),
  project: z.string().optional().describe('Only this project.'),
  run: z.string().optional().describe('Only this Run.'),
})

export const usageSummaryGroupOutputSchema = z.object({
  key: z.string(),
  inputTokens: z.number(),
  cachedInputTokens: z.number(),
  cacheWriteTokens: z.number(),
  outputTokens: z.number(),
  reasoningTokens: z.number(),
  estimatedCost: z.number().nullable(),
  currency: z.string().nullable(),
  unpricedObservations: z.number(),
})

export const usageLimitReadingOutputSchema = z.object({
  harnessKey: z.string(),
  bucket: z.string(),
  windowKind: z.string(),
  state: limitStateSchema,
  provenance: limitProvenanceSchema,
  scopeModel: z.string().nullable(),
  usedPercent: z.number().nullable(),
  resetsAt: z.number().nullable(),
  observedAt: z.number(),
})

export const usageSummaryOutputSchema = z.object({
  since: z.string(),
  until: z.string(),
  groupBy: z.enum(['day', 'model', 'harness', 'project', 'user', 'run']),
  costLabel: z.literal('estimate'),
  groups: z.array(usageSummaryGroupOutputSchema),
  limits: z.array(usageLimitReadingOutputSchema),
})

export type UsageSummaryOutput = z.infer<typeof usageSummaryOutputSchema>

function formatUtcTimestamp(unixSeconds: number): string {
  return new Date(unixSeconds * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ')
}

/** guidance/runtime-text.md §15 */
export function formatUsageSummary(summary: UsageSummaryOutput): string {
  const lines = [
    `Usage ${summary.since} to ${summary.until} by ${summary.groupBy} (estimated cost at public prices, not a bill):`,
  ]
  for (const group of summary.groups) {
    const costPart =
      group.estimatedCost !== null && group.currency
        ? `about ${group.estimatedCost.toFixed(2)} ${group.currency}`
        : 'cost unknown'
    lines.push(
      `- ${group.key}: ${group.inputTokens} in / ${group.outputTokens} out tokens (${group.cachedInputTokens} cached), ${costPart}`
    )
  }
  if (summary.limits.length > 0) {
    lines.push('Limits:')
    for (const limit of summary.limits) {
      const modelPart = limit.scopeModel ? ` (${limit.scopeModel})` : ''
      const resetPart =
        limit.resetsAt !== null
          ? `, resets ${formatUtcTimestamp(limit.resetsAt)} UTC`
          : ''
      lines.push(
        `- ${limit.harnessKey} ${limit.bucket}/${limit.windowKind}${modelPart}: ${limit.state}${limit.usedPercent === null ? '' : `, ${limit.usedPercent}% used`}${resetPart} (${limit.provenance})`
      )
    }
  }
  return lines.join('\n')
}

export function registerUsageTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    USAGE_SUMMARY_TOOL_NAME,
    {
      description: USAGE_SUMMARY_DESCRIPTION,
      inputSchema: usageSummaryInputSchema,
      outputSchema: usageSummaryOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      let projectId: string | undefined
      if (args.project) {
        if (args.project.startsWith('prj_')) {
          projectId = args.project
        } else {
          const resolved = await resolveProjectId(
            client,
            config.organizationId,
            args.project
          )
          if (resolved.error) return toolError(resolved.error)
          projectId = resolved.id
        }
      }

      const today = new Date().toISOString().slice(0, 10)
      const until = args.until ?? today
      const groupBy = args.groupBy ?? 'model'

      const result = await client.delivery.usage.summary(
        config.organizationId,
        {
          since: args.since,
          until,
          groupBy,
          ...(projectId ? { projectId } : {}),
          ...(args.run ? { runId: args.run } : {}),
        }
      )
      if (result.error) return toolError(result.error)

      return toolSuccess(formatUsageSummary(result.data), result.data)
    })
  )
}
