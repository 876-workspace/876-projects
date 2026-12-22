import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  planImportItemSchema,
  planImportResultSchema,
  planReconcileChangeSchema,
  planReconcileResultSchema,
} from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  formatPlanImportSummary,
  planFolderName,
} from '@876/projects/planning-folder'
import type { Config } from './config.js'
import { hasWriteScope } from './config.js'
import { requireWriteCapability } from './authorization.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { resolveProjectId } from './handlers.js'
import { formatCompletenessMessage } from '@876/projects/guidance'

export const PLAN_IMPORT_TOOL_NAME = 'plan.import'
export const PLAN_IMPORT_DESCRIPTION =
  'Import a planning folder into 876. plan.md, briefs, decisions and reports become a Plan with phases, Briefs, Decisions and Execution Reports. runbook.md and the files in guidance/, research/, verification/ and references/ become documents of the Plan. tools/ is skipped. Repeating an import updates what changed and never duplicates. Records edited in 876 since the last import are reported as conflicts, not overwritten. Files are never deleted. Requires projects:write.'

export const planImportSchema = z.strictObject({
  project: z.string().describe('Project id or key that owns the Plan.'),
  files: z
    .array(
      z.strictObject({
        path: z.string(),
        content: z.string(),
      })
    )
    .max(500)
    .describe(
      'Every file of the folder, with paths relative to the folder (for example briefs/01-api.md).'
    ),
  issue: z
    .string()
    .optional()
    .describe(
      "Issue the Plan's Run belongs to; created from plan.md when omitted."
    ),
  goal: z.string().optional().describe(
    // TODO(guidance): Parameter description for plan.import goal input (id, key or name).
    'Goal id, key or name.'
  ),
  dryRun: z
    .boolean()
    .optional()
    .describe(
      'Report what would be created, updated and staged without writing.'
    ),
  continues: z.string().optional().describe(
    // TODO(guidance): Parameter description for plan.import continues input.
    'Plan id to keep under this new folder name, when the folder was renamed.'
  ),
  supersedes: z.string().optional().describe(
    // TODO(guidance): Parameter description for plan.import supersedes input.
    'Plan id to mark superseded by the new Plan this import creates.'
  ),
})

export const planImportOutputSchema = z.object({
  ...planImportResultSchema.pick({ documents: true, skippedTools: true }).shape,
  items: z.array(planImportItemSchema),
  planId: z.string().nullable().optional(),
  runId: z.string().nullable().optional(),
  issueId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
  missingSections: planImportResultSchema.shape.missingSections,
  problems: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .optional(),
})

export const PLAN_RECONCILE_TOOL_NAME = 'plan.reconcile'
export const PLAN_RECONCILE_DESCRIPTION =
  'Reconcile existing Plan, Run, Brief, Decision, Issue, RunStep and Goal records for a project, Plan or Goal. Applies status cascades, adds missing Plan links, mirrors missing Plan phases into Run Steps, and reports suspected duplicate Issues without modifying them. Defaults to dryRun: true so nothing is written until confirmed. Requires projects:write.'

export const planReconcileSchema = z.strictObject({
  project: z.string().describe('Project id or key.'),
  plan: z.string().optional().describe('Optional Plan id or key.'),
  goal: z.string().optional().describe('Optional Goal id, key or name.'),
  dryRun: z
    .boolean()
    .default(true)
    .optional()
    .describe('Preview changes without writing. Defaults to true.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe(
      // TODO(guidance): Parameter description for plan.reconcile batch limit.
      'Maximum number of Runs to reconcile in one apply batch.'
    ),
  cursor: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe(
      // TODO(guidance): Parameter description for plan.reconcile pagination cursor.
      'Cursor returned as nextCursor by the previous apply batch.'
    ),
})

export const planReconcileOutputSchema = z.object({
  ...planReconcileResultSchema.shape,
  changes: z.array(planReconcileChangeSchema),
  warnings: z.array(z.string()),
})

function formatPlanReconcileSummary(result: {
  dryRun: boolean
  changes: Array<{
    record: string
    from: string | null
    to: string
    reason: string
  }>
  warnings: string[]
  nextCursor?: string | null
}): string {
  const header = result.dryRun
    ? `Reconcile preview: ${result.changes.length} change(s), ${result.warnings.length} warning(s).`
    : `Reconcile applied: ${result.changes.length} change(s), ${result.warnings.length} warning(s).`
  const lines = [header]
  if (result.changes.length === 0) {
    lines.push('No changes needed.')
  } else {
    for (const change of result.changes) {
      lines.push(
        `- ${change.record}: ${change.from ?? 'missing'} -> ${change.to} (${change.reason})`
      )
    }
  }
  for (const warning of result.warnings) {
    lines.push(`Warning: ${warning}`)
  }
  if (result.nextCursor) {
    lines.push(`More: call again with cursor "${result.nextCursor}".`)
  }
  return lines.join('\n')
}

export function registerPlanImportTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    PLAN_IMPORT_TOOL_NAME,
    {
      description: PLAN_IMPORT_DESCRIPTION,
      inputSchema: planImportSchema,
      outputSchema: planImportOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config)) {
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      }
      const authz = requireWriteCapability(config, 'documentation.manage')
      if (authz) return authz

      const resolved = await resolveProjectId(
        client,
        config.organizationId,
        args.project
      )
      if (resolved.error) {
        return toolError(resolved.error)
      }

      // The tool has no folder parameter; the plan's heading names it, so two different
      // plans in one project never share Plan and Run source refs.
      const folder = planFolderName(args.files)
      const result = await client.delivery.planImports.create(
        config.organizationId,
        resolved.id,
        {
          folder,
          files: args.files,
          issue: args.issue,
          ...(args.goal !== undefined ? { goal: args.goal } : {}),
          ...(args.continues !== undefined
            ? { continues: args.continues }
            : {}),
          ...(args.supersedes !== undefined
            ? { supersedes: args.supersedes }
            : {}),
          dryRun: args.dryRun,
        }
      )

      if (result.error) {
        return toolError(result.error)
      }

      const summary = formatPlanImportSummary(
        folder,
        result.data.items,
        result.data.problems,
        { ...result.data, dryRun: args.dryRun }
      )
      const completeness = result.data.missingSections ?? []
      return toolSuccess(
        [
          summary,
          ...completeness.map((finding) =>
            formatCompletenessMessage(
              'warn',
              finding.document,
              finding.missingSections
            )
          ),
        ].join('\n'),
        result.data
      )
    })
  )

  server.registerTool(
    PLAN_RECONCILE_TOOL_NAME,
    {
      description: PLAN_RECONCILE_DESCRIPTION,
      inputSchema: planReconcileSchema,
      outputSchema: planReconcileOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      if (!hasWriteScope(config)) {
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      }
      const authz = requireWriteCapability(config, 'documentation.manage')
      if (authz) return authz

      const resolved = await resolveProjectId(
        client,
        config.organizationId,
        args.project
      )
      if (resolved.error) {
        return toolError(resolved.error)
      }

      const result = await client.delivery.planReconcile.run(
        config.organizationId,
        resolved.id,
        {
          ...(args.plan !== undefined ? { plan: args.plan } : {}),
          ...(args.goal !== undefined ? { goal: args.goal } : {}),
          dryRun: args.dryRun ?? true,
          ...(args.limit !== undefined ? { limit: args.limit } : {}),
          ...(args.cursor !== undefined ? { cursor: args.cursor } : {}),
        }
      )

      if (result.error) {
        return toolError(result.error)
      }

      return toolSuccess(formatPlanReconcileSummary(result.data), result.data)
    })
  )
}
