import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  briefSchema,
  workflowTemplateSchema,
  docsApplyPatchResultSchema,
} from '@876/projects/contracts'
import type { Config } from './config.js'
import { requireWriteCapability } from './authorization.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

export function registerResearchWorkflowTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'run.workflow_apply',
    {
      description:
        'Optionally stage a workflow on a Run: research-only, research-then-implement, or implement-review. Creates ordered draft Briefs with predecessor lineage. Reapplying the same template is a no-op. Pass only each brief id to delegates; they pull projects_context.',
      inputSchema: z.strictObject({
        run: z.string().min(1).describe('Run ID to stage briefs on.'),
        template: workflowTemplateSchema.describe(
          'Optional workflow template to apply.'
        ),
      }),
      outputSchema: z.object({ briefs: z.array(briefSchema) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const denied = requireWriteCapability(config, 'execution.delegate', {
        runId: args.run,
      })
      if (denied) return denied
      const result = await client.delivery.runs.applyWorkflow(
        config.organizationId,
        args.run,
        args.template
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess(
            `Workflow ${args.template}: ${result.data.length} briefs.`,
            { briefs: result.data }
          )
    })
  )
  server.registerTool(
    'execution.report_promote',
    {
      description:
        'Promote a final research or design Execution Report to an internal Docs page draft, carrying sources and a link to the report. Repeating promotion updates the same page. Publication follows normal Docs review.',
      inputSchema: z.strictObject({
        report: z
          .string()
          .min(1)
          .describe('Final research or design Execution Report ID.'),
      }),
      outputSchema: z.object({ draft: docsApplyPatchResultSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const denied = requireWriteCapability(config, 'documentation.manage')
      if (denied) return denied
      const result = await client.delivery.reports.promote(
        config.organizationId,
        args.report
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess('Report promoted to a Docs draft.', {
            draft: result.data,
          })
    })
  )
}
