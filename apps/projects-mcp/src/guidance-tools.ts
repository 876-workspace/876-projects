import { z } from 'zod'
import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  guidanceResolveInputSchema,
  guidanceResolveResultSchema,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  resolveGuidance,
  systemGuidanceSeed,
  type GuidanceResolveInput,
  type GuidanceResolveResult,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'
import type { Config } from './config'
import { callerExecutionId } from './authorization'
import { GUIDANCE_CORE_VERSION } from './guidance-instructions'
import { readGuidanceCache, writeGuidanceCache } from './guidance-cache'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'

const resolutions = new Map<
  string,
  { at: number; result: GuidanceResolveResult }
>()
const bodies = new Map<
  string,
  {
    artifact: z.infer<typeof guidanceArtifactSchema>
    revision: z.infer<typeof guidanceRevisionSchema>
  }
>()
const hints = new Set<string>()

export async function lifecycleGuidanceHints(
  client: ProjectsOperatorClient,
  config: Config,
  name: string,
  input: Record<string, unknown>
): Promise<string[]> {
  const executionId = config.principal?.grant.executionId ?? callerExecutionId()
  if (!executionId) return []
  const boundary =
    name === 'execution_delegate'
      ? 'topology'
      : name === 'development_reconcile'
        ? 'reconciliation'
        : name === 'runs_complete'
          ? 'completion'
          : name === 'runs_update' && input.status === 'verifying'
            ? 'verification'
            : name === 'execution_update' && input.status === 'running'
              ? 'resume'
              : null
  // Every attributed call rechecks server facts, including Issue reads. Ordinary
  // activity never mints or renews native leases; only native adapters do that.
  const resolution = await resolveAssignmentGuidance(client, config, {
    executionId,
    boundary: boundary ?? 'startup',
    workIntent:
      boundary === 'verification'
        ? 'verification'
        : boundary === 'reconciliation'
          ? 'reconciliation'
          : 'implementation',
    recovery: boundary === 'resume',
    executionPattern: boundary === 'topology' ? 'orchestrated' : 'direct',
  })
  const delta = boundary
    ? resolution.required.flatMap((item) => {
        const key = `${executionId}:${item.revisionId}:${boundary}`
        if (hints.has(key)) return []
        hints.add(key)
        return [`${item.slug} (${item.revisionId}): ${item.card.summary}`]
      })
    : []
  return [
    ...delta,
    ...resolution.warnings.map((w) => `${w.code}: ${w.message}`),
  ]
}

export async function resolveAssignmentGuidance(
  client: ProjectsOperatorClient,
  config: Config,
  input: Partial<GuidanceResolveInput>
) {
  const parsed = guidanceResolveInputSchema.parse({
    bundledCoreVersion: GUIDANCE_CORE_VERSION,
    channel: config.guidanceMode === 'canary' ? 'canary' : 'stable',
    ...input,
  })
  const key = JSON.stringify([
    config.apiUrl,
    config.organizationId,
    config.principal?.grant.executionId,
    parsed,
  ])
  const previous = resolutions.get(key)
  if (previous && !parsed.executionId && Date.now() - previous.at < 300000)
    return previous.result
  const response = await client.guidance.resolve(
    config.organizationId,
    parsed,
    { signal: AbortSignal.timeout(3000) }
  )
  if (!response.error) {
    if (resolutions.size >= 200)
      resolutions.delete(resolutions.keys().next().value!)
    resolutions.set(key, { at: Date.now(), result: response.data })
    return response.data
  }
  if (previous)
    return {
      ...previous.result,
      compliance: {
        live: 'unknown' as const,
        tasks: 'unknown' as const,
        evidence: 'unknown' as const,
      },
      stale: true,
      warnings: [
        ...previous.result.warnings,
        { code: 'GUIDANCE_NOT_RESOLVED', message: response.error.message },
      ],
    }
  // Bundled cards preserve mandatory rules without impersonating published registry state.
  const entries = systemGuidanceSeed.map((entry, index) => ({
    artifact: {
      ...entry.artifact,
      id: `bundled:${entry.artifact.slug}`,
      status: 'published' as const,
      managedBy: 'seed' as const,
      stableRevisionId: `bundled:${index}`,
      canaryRevisionId: null,
      createdAt: 0,
      updatedAt: 0,
    },
    revision: {
      ...entry.revision,
      id: `bundled:${index}`,
      guidanceId: `bundled:${entry.artifact.slug}`,
      revision: 1,
      checksum: guidanceBodyDigest(entry.revision.bodyMarkdown),
      source: 'seed' as const,
      createdByUserId: null,
      createdAt: 0,
    },
  }))
  const result = resolveGuidance(entries, { ...parsed, harnessKey: undefined })
  return {
    ...result,
    guidanceDegraded: true,
    warnings: [
      ...result.warnings,
      { code: 'GUIDANCE_NOT_RESOLVED', message: response.error.message },
    ],
  }
}

export function registerGuidanceTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'guidance_resolve',
    {
      description:
        'Resolve required workflow cards before authorized work and at role, topology, resume, verification or reconciliation boundaries. Execution identity selects harness guidance. Use mode catalog for published discovery. Guidance failures remain visibly degraded and do not block authorized engineering.',
      inputSchema: guidanceResolveInputSchema,
      outputSchema: guidanceResolveResultSchema,
      annotations: { readOnlyHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const result = await resolveAssignmentGuidance(client, config, input)
      return toolSuccess(
        result.required
          .map((g) => `${g.slug} (${g.revisionId}): ${g.card.summary}`)
          .join('\n'),
        result
      )
    })
  )
  server.registerTool(
    'guidance_get',
    {
      description:
        'Read an exact published guidance body by slug and optional immutable revision. Verify its digest against the resolved card; drafts are not runtime-readable. Use guidance_resolve mode catalog to discover artifacts.',
      inputSchema: z.object({
        slug: z.string().describe('Published artifact slug.'),
        revision: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Exact immutable revision number; defaults to stable.'),
        digest: z
          .string()
          .optional()
          .describe('Expected body digest from the resolved card.'),
      }),
      outputSchema: z.object({
        artifact: guidanceArtifactSchema,
        revision: guidanceRevisionSchema,
      }),
      annotations: { readOnlyHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const cached =
        input.digest && input.revision !== undefined
          ? (bodies.get(input.digest) ??
            (await readGuidanceCache(input.digest, config.guidanceCacheDir)))
          : undefined
      if (
        cached &&
        input.revision !== undefined &&
        cached.artifact.slug === input.slug &&
        cached.revision.revision === input.revision
      )
        return toolSuccess(cached.revision.bodyMarkdown, cached)
      const response = await client.guidance.retrieve(
        config.organizationId,
        input.slug,
        input.revision,
        { signal: AbortSignal.timeout(3000) }
      )
      if (response.error) return toolError(response.error)
      const body = response.data
      const digest = guidanceBodyDigest(body.revision.bodyMarkdown)
      if (
        digest !== body.revision.checksum ||
        (input.digest && digest !== input.digest)
      )
        return toolError(
          'projects/guidance-digest-mismatch',
          'Guidance digest did not match. Re-resolve before retrying.'
        )
      bodies.set(digest, body)
      try {
        await writeGuidanceCache(body, config.guidanceCacheDir)
      } catch {
        console.error(
          '[876 Projects guidance] Immutable cache write failed; verified remote content remains available.'
        )
      }
      return toolSuccess(body.revision.bodyMarkdown, body)
    })
  )
}

export function registerGuidanceResources(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerResource(
    'projects-guidance',
    new ResourceTemplate('projects-guidance://system/{slug}/{revision}', {
      list: undefined,
    }),
    {
      title: 'Immutable Projects guidance',
      mimeType: 'text/markdown',
      description:
        'Published immutable revisions; use guidance_resolve to discover slugs and revision numbers.',
    },
    async (uri, variables) => {
      const slug = z.string().parse(variables.slug)
      const revision = z.coerce
        .number()
        .int()
        .positive()
        .parse(variables.revision)
      const response = await client.guidance.retrieve(
        config.organizationId,
        slug,
        revision,
        { signal: AbortSignal.timeout(3000) }
      )
      if (response.error) throw new Error(response.error.message)
      const body = response.data.revision
      if (guidanceBodyDigest(body.bodyMarkdown) !== body.checksum)
        throw new Error('Guidance integrity violation')
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: body.bodyMarkdown,
            _meta: { digest: body.checksum, revisionId: body.id },
          },
        ],
      }
    }
  )
}
