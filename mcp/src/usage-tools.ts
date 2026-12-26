import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  executionRoleSchema,
  formatLimitQuantity,
  formatResetDuration,
  formatUsageReadingAge,
  usageAccountLimitsSchema,
  usageLimitReadingSchema,
  usageSummaryGroupBySchema,
  usageSummaryGroupSchema,
  usageSummarySchema,
  type UsageFigures,
} from '@876/projects'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { resolveProjectId } from './handlers.js'

export const USAGE_SUMMARY_TOOL_NAME = 'usage.summary'
export const USAGE_SUMMARY_DESCRIPTION =
  'Show token use, of a Run, Issue, Plan, phase, Brief, session or account, or of a period, grouped by any of these or by day, model, harness, project, user, role, stage, funding or agent, and the latest subscription limit readings per harness. API-price value is what the tokens would cost at public API prices. Paid is money charged beyond a subscription. Neither is an invoice. Use it to plan how many workers to run and on which models.'

/** More groups than this are added up in one last line. */
const MAX_GROUPS = 25

export const usageSummaryInputSchema = z.strictObject({
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      'Start date, YYYY-MM-DD. Leave it out to count everything that the named work used.'
    ),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('End date, YYYY-MM-DD; defaults to today.'),
  groupBy: usageSummaryGroupBySchema
    .optional()
    .describe('Defaults to model. agent needs execution.'),
  project: z.string().optional().describe('Only this project, by key or id.'),
  run: z.string().optional().describe('Only this Run.'),
  issue: z.string().optional().describe('Only this Issue, by key or id.'),
  plan: z.string().optional().describe('Only this Plan, by key or id.'),
  phase: z
    .string()
    .optional()
    .describe('Only this phase, by id, or by number together with plan.'),
  brief: z
    .string()
    .optional()
    .describe('Only this Brief, by id, or by key together with plan or run.'),
  execution: z.string().optional().describe('Only this agent session, by id.'),
  account: z.string().optional().describe('Only this account, by id.'),
  role: executionRoleSchema.optional().describe('Only sessions in this role.'),
  descendants: z
    .enum(['include', 'exclude'])
    .optional()
    .describe('Whether sessions that the matching ones started count too; they do by default.'),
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

const money = (amount: string, currency: string) =>
  `${Number(amount).toFixed(2)} ${currency}`

/** Tokens, then the amounts, each only when it is known, then what is missing. */
export function formatUsageFigures(figures: UsageFigures): string {
  const tokens = (count: number | null) => count ?? 'unknown'
  const { apiValue, currency, cash } = figures
  return [
    `${tokens(figures.inputTokens)} in (${tokens(figures.cachedInputTokens)} cached) / ${tokens(figures.outputTokens)} out tokens`,
    apiValue !== null && currency !== null
      ? `API-price value ${money(apiValue, currency)}`
      : 'API-price value unknown',
    ...(figures.unpricedRequests > 0
      ? [
          figures.unpricedRequests === 1
            ? '1 request without a price'
            : `${figures.unpricedRequests} requests without a price`,
        ]
      : []),
    ...(cash !== null
      ? [
          `paid ${money(cash, figures.cashCurrency ?? currency ?? 'USD')}${figures.cashState === 'estimated' ? ' (estimated)' : ''}`,
        ]
      : []),
    ...(figures.completeness === 'complete'
      ? []
      : [
          `partial: ${figures.incompleteExecutions} of ${figures.executions} sessions`,
        ]),
  ].join(', ')
}

/** guidance/runtime-text.md §15 */
export function formatUsageSummary(summary: UsageSummaryOutput, now = Math.floor(Date.now() / 1000)): string {
  const period = summary.since
    ? `${summary.since} to ${summary.until}`
    : `until ${summary.until}`
  const lines = [
    `Usage ${period} by ${summary.groupBy}:`,
    `Total: ${formatUsageFigures(summary.total)}`,
  ]
  for (const group of summary.groups)
    lines.push(`- ${group.label ?? group.key}: ${formatUsageFigures(group)}`)
  if (summary.rest)
    lines.push(`- ${summary.rest.groups} more: ${formatUsageFigures(summary.rest)}`)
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
          ...(args.since ? { since: args.since } : {}),
          until,
          groupBy,
          limit: MAX_GROUPS,
          ...(projectId ? { projectId } : {}),
          ...(args.run ? { runId: args.run } : {}),
          ...(args.issue ? { issueId: args.issue } : {}),
          ...(args.plan ? { planId: args.plan } : {}),
          ...(args.phase ? { phaseId: args.phase } : {}),
          ...(args.brief ? { briefId: args.brief } : {}),
          ...(args.execution ? { executionId: args.execution } : {}),
          ...(args.account ? { accountId: args.account } : {}),
          ...(args.role ? { role: args.role } : {}),
          ...(args.descendants ? { descendants: args.descendants } : {}),
        }
      )
      if (result.error) return toolError(result.error)

      return toolSuccess(formatUsageSummary(result.data), result.data)
    })
  )
}
