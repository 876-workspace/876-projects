import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsEffectivePolicySchema,
  type DocsEffectivePolicy,
} from '@876/projects/contracts'
import { requireReadCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'

export const DOCS_POLICY_TOOL_TEXT = {
  description:
    'Read the documentation policy in force for a Project: enforcement (advisory, required, strict or disabled), scope (contracts or all), profile, depth, review before publishing, agent rights, discovery settings and the organization floor, each with where it came from (project, organization or built-in). Read it before documenting instead of reading policy prose. Read-only.',
  project: 'Project ID or key; defaults to PROJECTS_PROJECT_ID.',
}

export function formatDocsPolicy(policy: DocsEffectivePolicy): string {
  const source = (field: keyof DocsEffectivePolicy['sources']) =>
    policy.sources[field] ?? 'built-in'
  return [
    `Enforcement: ${policy.enforcement} (${source('enforcement')}). Scope: ${policy.scope} (${source('scope')}). Run gate: ${policy.gate}.`,
    `Profile: ${policy.profile}. Depth: ${policy.depth}. Review before publishing: ${policy.publishing.requireReview ? 'on' : 'off'}.`,
    `Agents may draft: ${policy.agentRights.draft ? 'yes' : 'no'}; publish: ${policy.agentRights.publish ? 'yes' : 'no'}.`,
    `Organization floor: ${policy.floor.enforcement}, ${policy.floor.scope}${policy.floor.allowDisabled ? ', projects may disable' : ''}.`,
  ].join('\n')
}

export function registerDocsPolicyTool(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'docs_policy.get',
    {
      outputSchema: docsEffectivePolicySchema,
      description: DOCS_POLICY_TOOL_TEXT.description,
      inputSchema: lenientSchema(
        z.strictObject({
          project: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe(DOCS_POLICY_TOOL_TEXT.project),
        })
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireReadCapability(config, 'documentation.read', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.policy.effective(
        config.organizationId,
        ref
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatDocsPolicy(result.data), result.data)
    })
  )
}
