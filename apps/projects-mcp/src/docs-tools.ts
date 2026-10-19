import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsApplyInputSchema,
  docsApplyPageCreateSchema,
  docsApplyPatchSectionSchema,
  docsBlockReasonSchema,
  docsContextInputSchema,
  docsContextResultSchema,
  docsDraftedBySchema,
  docsSectionKeySchema,
} from '@876/projects/contracts'

import { requireWriteCapability } from './authorization'
import type { Config } from './config'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format'

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

const shape = docsContextInputSchema.shape
const docsContextParamsSchema = z.strictObject({
  projectId: z.string().trim().min(1).describe('Existing Project ID or key.'),
  runId: shape.runId.describe('Current implementation Run ID, if any.'),
  issueId: shape.issueId.describe('Driving Issue ID, if any.'),
  repositoryId: shape.repositoryId.describe(
    'Repository scope for the change set.'
  ),
  baseRevision: shape.baseRevision.describe(
    'Base revision the change set is computed from.'
  ),
  headRevision: shape.headRevision.describe(
    'Head revision the change set is computed to.'
  ),
  changedPaths: shape.changedPaths.describe(
    'Repository-root paths changed by this work.'
  ),
  contracts: shape.contracts.describe(
    'Machine-readable contract changes with fingerprints.'
  ),
  behavioralHints: shape.behavioralHints.describe(
    'Behavioral change hints for advisory Tier 3 impact.'
  ),
  newFeature: shape.newFeature.describe(
    'Whether this work adds a new feature.'
  ),
  behaviorChange: shape.behaviorChange.describe(
    'Whether this work changes existing behavior.'
  ),
  applicationEntityId: shape.applicationEntityId.describe(
    'Application anchor for unmapped-path stub placement.'
  ),
})

export function registerDocsTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'docs_context',
    {
      description:
        'One bounded Docs read: server-known change scope, mapped entities, proposed stubs, Docs pages/sections, obligations, fingerprints, freshness, and draft/published state. Call before docs_apply.',
      inputSchema: docsContextParamsSchema,
      outputSchema: docsContextResultSchema,
      annotations: read,
    },
    withToolErrorBoundary(async (args) => {
      const { projectId, ...input } = args
      const result = await client.docs.context(
        config.organizationId,
        projectId,
        input
      )
      if (result.error) return toolError(result.error)
      const data = result.data
      const sectionCount = data.pages.reduce(
        (total, entry) => total + entry.sections.length,
        0
      )
      const draftCount = data.pages.filter(
        (entry) => entry.draftRevisionId !== null
      ).length
      const summary = [
        `Change scope: ${data.changeScope.changedPaths.length} paths, ${data.changeScope.contracts.length} contracts.`,
        `Entities: ${data.entities.length} mapped, ${data.proposedStubs.length} proposed stubs, ${data.unmappedPaths.length} unmapped paths.`,
        `Docs: ${data.pages.length} pages, ${sectionCount} sections, ${draftCount} drafts.`,
        `Obligations: ${data.obligations.length} persisted, ${data.computedObligations.length} computed (${data.computedObligations.filter((o) => o.tier === 1).length} Tier 1).`,
        `Fingerprints: ${data.fingerprints.length} bindings. Generators: ${data.generatorsAvailable.length === 0 ? 'none' : data.generatorsAvailable.join(', ')}.`,
        `Coverage: ${data.coverage.counts.documented}/${data.coverage.counts.total} documented` +
          (data.coverage.next.length > 0
            ? `; next: ${data.coverage.next.map((entry) => `${entry.entityKey} (${entry.state})`).join(', ')}`
            : '; nothing queued') +
          '.',
        data.unresolvedFlags.length > 0
          ? `Unresolved: ${data.unresolvedFlags.join(', ')}.`
          : 'No unresolved cross-check flags.',
      ].join('\n')
      return toolSuccess(summary, data)
    })
  )

  server.registerTool(
    'docs_apply',
    {
      description:
        'The one Docs mutation: patch writes draft section snapshots (exactly one of pageRef or createPage), attest records reviewed-no-change, blocked records a structured blocker and opens Docs debt, waive records an explicit human grant (human callers only). Runs authorize against their own run grant.',
      inputSchema: docsApplyParamsSchema,
      outputSchema: docsApplyOutputSchema,
      annotations: write,
    },
    withToolErrorBoundary(async (args) => {
      const authz = requireWriteCapability(
        config,
        args.operation === 'waive'
          ? 'documentation.manage'
          : 'documentation.propose',
        {
          runId: args.runId,
        }
      )
      if (authz) return authz
      const parsed = docsApplyInputSchema.safeParse(stripParams(args))
      if (!parsed.success) return invalidArguments(parsed.error)
      const result = await client.docs.apply(
        config.organizationId,
        args.projectId,
        parsed.data
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatApply(result.data), result.data)
    })
  )
}

const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}

const docsApplyParamsSchema = z.strictObject({
  projectId: z.string().trim().min(1).describe('Existing Project ID or key.'),
  operation: z
    .enum(['patch', 'attest', 'blocked', 'waive'])
    .describe(
      'patch writes draft sections; attest records reviewed-no-change; blocked records a structured blocker; waive records a human grant (grantedBy).'
    ),
  runId: z.string().trim().min(1).describe('Run performing the Docs update.'),
  pageRef: z
    .string()
    .trim()
    .min(1)
    .max(320)
    .optional()
    .describe('Patch target: existing Docs page ID or key.'),
  createPage: docsApplyPageCreateSchema
    .optional()
    .describe('Patch target: create this Docs page, then patch it.'),
  sections: z
    .array(docsApplyPatchSectionSchema)
    .max(200)
    .optional()
    .describe(
      'Patch sections; pass expectedVersion from docs_context for updates.'
    ),
  executionId: z
    .string()
    .min(1)
    .optional()
    .describe('Patch provenance: authoring execution ID.'),
  branch: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe('Patch provenance: source branch.'),
  pullRequestUrl: z
    .string()
    .url()
    .max(2000)
    .optional()
    .describe('Patch provenance: pull request URL.'),
  draftedBy: docsDraftedBySchema
    .optional()
    .describe('Patch provenance: draft author.'),
  obligationId: z
    .string()
    .min(1)
    .optional()
    .describe('Attest/blocked/waive target obligation ID.'),
  sectionKeys: z
    .array(docsSectionKeySchema)
    .max(200)
    .optional()
    .describe('Attest: reviewed section keys.'),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .optional()
    .describe(
      'Patch: why this revision exists (stored on the revision, never in reader prose). Attest: why no Docs change was needed. Waive: why the obligation is waived.'
    ),
  sourceRevision: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe('Attest: source revision reviewed.'),
  fingerprintReviewed: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe('Attest: contract fingerprint reviewed, if any.'),
  actor: docsDraftedBySchema.optional().describe('Attest/blocked actor.'),
  blockReason: docsBlockReasonSchema
    .optional()
    .describe('Blocked: structured block reason.'),
  detail: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .describe('Blocked: extra detail for the Docs-debt Issue.'),
  grantedBy: docsDraftedBySchema
    .optional()
    .describe('Waive: human grantor (kind must be user).'),
})

const docsApplyOutputSchema = z.object({
  object: z.literal('projects.docs-apply'),
  operation: z.enum(['patch', 'attest', 'blocked', 'waive']),
  pageId: z.string().optional(),
  pageKey: z.string().optional(),
  pageCreated: z.boolean().optional(),
  revisionId: z.string().optional(),
  revisionState: z.string().optional(),
  sections: z
    .array(
      z.object({
        key: z.string(),
        sectionId: z.string().nullable(),
        version: z.number(),
      })
    )
    .optional(),
  obligationId: z.string().optional(),
  attestationId: z.string().optional(),
  debtIssueId: z.string().optional(),
  waiverId: z.string().optional(),
  state: z.string().optional(),
  warnings: z
    .array(
      z.object({
        key: z.string(),
        code: z.string(),
        message: z.string(),
      })
    )
    .optional(),
})

type DocsApplyParams = z.infer<typeof docsApplyParamsSchema>

function stripParams(args: DocsApplyParams): Record<string, unknown> {
  const { projectId: _projectId, ...rest } = args
  return Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined)
  )
}

function invalidArguments(error: z.ZodError): ToolResult {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join(', '),
  })
}

function formatApply(
  data:
    | {
        operation: 'patch'
        pageKey: string
        revisionId: string
        pageCreated: boolean
        sections: Array<{ key: string; version: number }>
      }
    | { operation: 'attest'; obligationId: string; attestationId: string }
    | { operation: 'blocked'; obligationId: string; debtIssueId: string }
    | { operation: 'waive'; obligationId: string; waiverId: string }
): string {
  switch (data.operation) {
    case 'patch':
      return (
        `Draft ${data.revisionId} on ${data.pageCreated ? 'new' : 'existing'} page '${data.pageKey}': ` +
        data.sections.map((s) => `${s.key} v${s.version}`).join(', ')
      )
    case 'attest':
      return `Obligation ${data.obligationId} attested (${data.attestationId}).`
    case 'blocked':
      return `Obligation ${data.obligationId} blocked; Docs debt ${data.debtIssueId}.`
    case 'waive':
      return `Obligation ${data.obligationId} waived (${data.waiverId}).`
  }
}
