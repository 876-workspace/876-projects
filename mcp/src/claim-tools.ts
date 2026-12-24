import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { fingerprintFromText } from '@876/projects/defect-fingerprint'

import { requireWriteCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const FINGERPRINT = /^df\d+:[0-9a-f]{12}$/

export const issueClaimOrCreateSchema = z.object({
  project: z
    .string()
    .trim()
    .min(1)
    .describe('Project ID or key (such as CONSOLE).'),
  fingerprint: z
    .string()
    .trim()
    .min(1)
    .describe(
      'A `df1:` defect fingerprint, or the failing command, test id or error text to fingerprint (then repository is required).'
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe('Title of the Issue to create when none matches.'),
  finding: z
    .enum(['owned_defect', 'operational', 'unverified'])
    .describe(
      'owned_defect: evidence shows a defect in software the Project owns. operational: a host, quota, network, provider, install or session failure. unverified: the cause is not confirmed. Only owned_defect creates a new Issue.'
    ),
  scope: z
    .array(z.string().trim().min(1).max(500))
    .max(200)
    .optional()
    .describe('Path globs you will change.'),
  evidence: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .describe('One line of evidence.'),
  join: z
    .boolean()
    .optional()
    .describe(
      'Share a claimed Issue: the same delivery, a review or a fix pass.'
    ),
  repository: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Repository the failure was seen in, such as owner/name.'),
  branch: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Branch the failure was seen on.'),
  session: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Your Projects session; defaults to the current one.'),
})

/**
 * `issue.claim_or_create`: claims the open Issue that already tracks this
 * failure, or creates and claims one, in one server transaction. Registered
 * as an action on the existing `issue` resource, not a new tool.
 */
export function registerClaimTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'issue.claim_or_create',
    {
      description:
        'Claim the open Issue for a confirmed defect in software the Project owns, or create and claim one, so two agents never fix the same defect. Do not use it for a host, quota, network or install failure, or a failed check with an unknown cause: record those in the Execution Report. A refused call names the Issue and holder: wait, join or pick other work.',
      inputSchema: issueClaimOrCreateSchema,
      outputSchema: z.discriminatedUnion('outcome', [
        z.object({
          outcome: z.literal('created'),
          issue: z.object({ id: z.string(), identifier: z.string() }),
          claimId: z.string(),
          line: z.string(),
        }),
        z.object({
          outcome: z.literal('claimed'),
          issue: z.object({ id: z.string(), identifier: z.string() }),
          claimId: z.string(),
          line: z.string(),
        }),
        z.object({
          outcome: z.literal('not_recorded'),
          issue: z.null(),
          claimId: z.null(),
          line: z.string(),
        }),
      ]),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const authz = requireWriteCapability(config, 'issue.create')
      if (authz) return authz
      const session = args.session ?? process.env.PROJECTS_EXECUTION_ID?.trim()
      if (!session)
        return toolError({
          code: 'validation/invalid-arguments',
          message:
            'session: no current Projects session; pass your session id.',
        })
      let fingerprint: string
      let normalized: string
      if (FINGERPRINT.test(args.fingerprint)) {
        fingerprint = args.fingerprint
        normalized = args.fingerprint
      } else {
        if (!args.repository)
          return toolError({
            code: 'validation/invalid-arguments',
            message:
              'repository: required when fingerprint is failure text rather than a df1: hash.',
          })
        const computed = fingerprintFromText(args.repository, args.fingerprint)
        fingerprint = computed.hash
        normalized = computed.normalized
      }
      const result = await client.agentSessions.claimOrCreate(
        config.organizationId,
        {
          sessionId: session,
          projectKey: args.project,
          fingerprint,
          normalized,
          title: args.title,
          finding: args.finding,
          evidence: args.evidence,
          ...(args.scope ? { scope: args.scope } : {}),
          ...(args.join ? { join: true } : {}),
          ...(args.repository ? { repository: args.repository } : {}),
          ...(args.branch ? { branch: args.branch } : {}),
        }
      )
      if (result.error !== null) return toolError(result.error)
      return toolSuccess(`${result.data.line} (${fingerprint})`, result.data)
    })
  )
}
