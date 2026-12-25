import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  formatLimitQuantity,
  formatResetDuration,
  formatUsageReadingAge,
  usageAccountLimitsSchema,
  usageLimitReadingSchema,
  usageSummaryGroupSchema,
  usageSummarySchema,
} from '@876/projects'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { resolveProjectId } from './handlers.js'

export const USAGE_SUMMARY_TOOL_NAME = 'usage.summary'
export const USAGE_SUMMARY_DESCRIPTION =
  'Show token use and cost, grouped by day, model, harness, project, user or Run, and the latest subscription limit readings per harness. Costs may be reported or estimated at public model prices and are not your bill. Use it to plan how many workers to run and on which models.'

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

export const usageSummaryGroupOutputSchema = usageSummaryGroupSchema

export const usageLimitReadingOutputSchema = usageLimitReadingSchema

export const usageAccountLimitsOutputSchema = usageAccountLimitsSchema

export const usageSummaryOutputSchema = usageSummarySchema

export type UsageSummaryOutput = z.infer<typeof usageSummaryOutputSchema>

function formatUtcTimestamp(unixSeconds: number): string {
  return new Date(unixSeconds * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ')
}

/** guidance/runtime-text.md §15 */
export function formatUsageSummary(summary: UsageSummaryOutput, now = Math.floor(Date.now() / 1000)): string {
  const lines = [
    `Usage ${summary.since} to ${summary.until} by ${summary.groupBy} (reported or estimated costs, not a bill):`,
  ]
  for (const group of summary.groups) {
    const costPart =
      group.cost !== null && group.currency && group.costBasis !== 'unknown'
        ? `${group.cost.toFixed(2)} ${group.currency} (${group.costBasis})`
        : 'cost unknown'
    const unpricedPart = group.unpricedObservations > 0
      ? `, excludes ${group.unpricedObservations} unpriced`
      : ''
    const tokens = (count: number | null) => count ?? 'unknown'
    const partialPart =
      group.completeness === 'complete'
        ? ''
        : `, partial: ${group.incompleteExecutions} sessions incomplete`
    lines.push(
      `- ${group.key}: ${tokens(group.inputTokens)} in / ${tokens(group.outputTokens)} out tokens (${tokens(group.cachedInputTokens)} cached), ${costPart}${unpricedPart}${partialPart}`
    )
  }
  if (summary.limits.length > 0) {
    lines.push('Limits:')
    for (const account of summary.limits) {
      const tightestReset =
        account.tightestWindow?.resetsIn !== null &&
        account.tightestWindow?.resetsIn !== undefined
          ? `, resets in ${formatResetDuration(account.tightestWindow.resetsIn)}`
          : ''
      const tightestPart = account.tightestWindow
        ? `; tightest ${account.tightestWindow.windowKind} (${formatLimitQuantity(account.tightestWindow)}${tightestReset}, ${formatUsageReadingAge(account.tightestWindow.observedAt, now)})`
        : ''
      lines.push(
        `- ${account.label} (${account.providerKey}, ${account.kind}, ${account.status}${tightestPart}):`
      )
      for (const limit of account.windows) {
        const scopePart = limit.scope !== 'account' ? ` [${limit.scope}]` : ''
        const modelPart = limit.scopeModel ? ` (${limit.scopeModel})` : ''
        const resetPart =
          limit.resetsAt !== null
            ? `, resets ${formatUtcTimestamp(limit.resetsAt)} UTC`
            : limit.resetsIn !== null
              ? `, resets in ${formatResetDuration(limit.resetsIn)}`
              : ''
        const state = limit.state === 'exhausted' && limit.resetsAt !== null && limit.resetsAt <= now ? 'unknown' : limit.state
        lines.push(
          `  - ${limit.harnessKey} ${limit.bucket}/${limit.windowKind}${scopePart}${modelPart}: ${state}, ${formatLimitQuantity(limit)}${resetPart} (${limit.provenance}, ${limit.confidence}), ${formatUsageReadingAge(limit.observedAt, now)}`
        )
      }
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
