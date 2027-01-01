import {
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'
import { vocabularyResourceText } from './vocabulary-instructions.js'
import {
  readProjectManifest,
  repoContractFromManifest,
} from '@876/agent-runtime'
import { z } from 'zod'
import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  featureFilterApplies,
  guidanceResolveInputSchema,
  guidanceResolveResultSchema,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  resolveGuidance,
  systemGuidanceSeed,
  type GuidanceResolveInput,
  type GuidanceResolveResult,
  type GuidanceTargetResult,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'
import type { Config } from './config.js'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import {
  DEFAULT_FEATURES,
  filterFeatureInstructions,
  guidanceCardEnabled,
  mentionsDisabledFeature,
} from './feature-policy.js'
import { GUIDANCE_CORE_VERSION } from './guidance-instructions.js'
import { readGuidanceCache, writeGuidanceCache } from './guidance-cache.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { settingsLine } from './preference-tools.js'
import { readOriginRemoteUrl } from './project-source-observation.js'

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

/** Dropped when the published guidance version changes so nothing stale is served. */
export function clearGuidanceCaches() {
  resolutions.clear()
  bodies.clear()
}

export async function resolveAssignmentGuidance(
  client: ProjectsOperatorClient,
  config: Config,
  input: Partial<GuidanceResolveInput>,
  cwd: string = process.cwd()
) {
  const manifest = readProjectManifest(cwd)
  const manifestMatchesOrg =
    manifest.status === 'ok' &&
    manifest.manifest.organization === config.organizationId
  const manifestProject = manifestMatchesOrg
    ? manifest.manifest.project
    : undefined
  const repoContract =
    input.repoContract && input.repoContract !== 'unknown'
      ? input.repoContract
      : manifest.status === 'ok' && !manifestMatchesOrg
        ? 'stale'
        : repoContractFromManifest(manifest)
  const projectId =
    input.projectId ??
    (process.env.PROJECTS_PROJECT_ID?.trim() || undefined) ??
    manifestProject
  const repository = input.repository ?? (await readOriginRemoteUrl(cwd))
  const parsed = guidanceResolveInputSchema.parse({
    bundledCoreVersion: GUIDANCE_CORE_VERSION,
    channel: config.guidanceMode === 'canary' ? 'canary' : 'stable',
    ...(config.principal?.grant.executionId
      ? { executionId: config.principal.grant.executionId }
      : {}),
    ...input,
    repoContract,
    ...(projectId ? { projectId } : {}),
    ...(repository ? { repository } : {}),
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

export function targetLines(
  targets?: readonly GuidanceTargetResult[] | null
): string[] {
  if (!targets || targets.length === 0) return []
  return targets.map((target) => {
    const harness = target.input.harness ?? 'any'
    const model = target.input.model ?? 'any'
    return target.resolved === null
      ? `Target ${harness}/${model}: model not in the catalog; no model guidance`
      : target.guidance.length
        ? `Target ${harness}/${model}: ${target.guidance.map((g) => g.slug).join(', ')}`
        : `Target ${harness}/${model}: no model guidance`
  })
}

export function registerGuidanceTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  getFeatures: () => AgentFeatures = () => DEFAULT_FEATURES
) {
  server.registerTool(
    'context.guidance',
    {
      description:
        "Resolve the guidance and settings that apply to your work: call it at startup and at role, topology, resume, verification or reconciliation boundaries. Your Execution selects harness and model guidance; pass model if you have no Execution. When you plan delegation, pass targets (harness and model of each candidate worker) to get each one's guidance before you write its Brief. No guidance for a target is a normal empty result. Use mode catalog for published discovery; pass paths to narrow guidance to the files you touch and teamIds to add guidance from other teams. Guidance failures stay visibly degraded and never block authorized work.",
      inputSchema: guidanceResolveInputSchema,
      outputSchema: guidanceResolveResultSchema,
      annotations: { readOnlyHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const resolved = await resolveAssignmentGuidance(client, config, input)
      const applies = (card: (typeof resolved.required)[number]) =>
        !featureFilterApplies(card.kind) ||
        (guidanceCardEnabled(card.slug, getFeatures()) &&
          !mentionsDisabledFeature(JSON.stringify(card), getFeatures()))
      const required = resolved.required.filter(applies)
      const recommended = resolved.recommended.filter(applies)
      const optional = resolved.optional.filter(applies)
      const returnedCards = [...required, ...recommended, ...optional]
      const stats =
        resolved.stats !== undefined &&
        returnedCards.every((card) => card.stats !== undefined)
          ? (() => {
              const totalLines = returnedCards.reduce(
                (sum, card) => sum + (card.stats?.lines ?? 0),
                0
              )
              const totalBytes = returnedCards.reduce(
                (sum, card) => sum + (card.stats?.bytes ?? 0),
                0
              )
              return {
                lines: totalLines,
                bytes: totalBytes,
                tokensEstimate: Math.ceil(totalBytes / 4),
              }
            })()
          : resolved.stats
      const result = {
        ...resolved,
        required,
        recommended,
        optional,
        ...(stats !== undefined ? { stats } : {}),
      }
      const listed =
        input.mode === 'catalog' || result.required.length === 0
          ? [...result.required, ...result.recommended, ...result.optional]
          : result.required
      const cardLines = listed
        .map((g) => {
          const base = `${g.slug} (${g.revisionId}): ${g.card.summary}`
          return g.source && typeof g.source === 'object' && g.source.shared
            ? `${base} — ${g.name} (shared, revision ${g.source.revision})`
            : base
        })
        .join('\n')
      const unread = result.warnings.find(
        (warning) => warning.code === 'projects/preferences-unavailable'
      )
      const line = unread
        ? `Project settings: ${unread.message}`
        : settingsLine(result.preferences ?? [], getFeatures())
      const releaseLine = result.releaseState ?? ''
      return toolSuccess(
        [line, releaseLine, cardLines, ...targetLines(result.targets)]
          .filter(Boolean)
          .join('\n'),
        result
      )
    })
  )
  server.registerTool(
    'guidance.get',
    {
      description:
        'Read an exact published guidance body by slug and optional immutable revision. Pass projectId to get the artifact that wins for that project. Verify its digest against the resolved card; drafts are not runtime-readable. Use projects_context mode catalog to discover artifacts.',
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
        projectId: z
          .string()
          .optional()
          .describe('Project whose scoped guidance should win.'),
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
      ) {
        if (
          featureFilterApplies(cached.artifact.kind) &&
          mentionsDisabledFeature(cached.revision.bodyMarkdown, getFeatures())
        )
          return toolError(
            'projects/guidance-unavailable',
            'Guidance is unavailable for the enabled features.'
          )
        return toolSuccess(cached.revision.bodyMarkdown, cached)
      }
      const response = await client.guidance.retrieve(
        config.organizationId,
        input.slug,
        { revision: input.revision, projectId: input.projectId },
        { signal: AbortSignal.timeout(3000) }
      )
      if (response.error) return toolError(response.error)
      const body = response.data
      if (
        body.artifact.slug !== input.slug ||
        (input.revision !== undefined &&
          body.revision.revision !== input.revision)
      ) {
        return toolError(
          'projects/guidance-unavailable',
          'The API did not return the requested guidance revision. Re-resolve before retrying.'
        )
      }
      if (
        featureFilterApplies(body.artifact.kind) &&
        mentionsDisabledFeature(body.revision.bodyMarkdown, getFeatures())
      )
        return toolError(
          'projects/guidance-unavailable',
          'Guidance is unavailable for the enabled features.'
        )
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
  config: Config,
  getFeatures: () => AgentFeatures = () => DEFAULT_FEATURES
) {
  const readGuidance = async (uri: URL, variables: Record<string, string>) => {
    const slug = z.string().parse(variables.slug)
    const revision = z.coerce
      .number()
      .int()
      .positive()
      .parse(variables.revision)
    const response = await client.guidance.retrieve(
      config.organizationId,
      slug,
      { revision },
      { signal: AbortSignal.timeout(3000) }
    )
    if (response.error) throw new Error(response.error.message)
    const body = response.data.revision
    if (
      featureFilterApplies(response.data.artifact.kind) &&
      mentionsDisabledFeature(body.bodyMarkdown, getFeatures())
    )
      throw new Error('Guidance is unavailable for the enabled features.')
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
  server.registerResource(
    'projects-guidance',
    new ResourceTemplate('projects-guidance://system/{slug}/{revision}', {
      list: undefined,
    }),
    {
      title: 'Immutable Projects guidance',
      mimeType: 'text/markdown',
      description:
        'Published immutable revisions; use projects_context to discover slugs and revision numbers.',
    },
    async (uri, variables) =>
      readGuidance(uri, {
        slug: String(variables.slug),
        revision: String(variables.revision),
      })
  )
  const staticResources: Record<string, { text: string; mimeType: string }> = {
    '876://rules/orchestrator': {
      text: ORCHESTRATOR_INSTRUCTIONS,
      mimeType: 'text/plain',
    },
    '876://rules/worker': { text: WORKER_INSTRUCTIONS, mimeType: 'text/plain' },
    '876://vocabulary': {
      text: vocabularyResourceText(),
      mimeType: 'text/markdown',
    },
  }
  for (const [uri, entry] of Object.entries(staticResources))
    server.registerResource(
      uri,
      uri,
      { mimeType: entry.mimeType },
      async () => ({
        contents: [
          {
            uri,
            mimeType: entry.mimeType,
            text: filterFeatureInstructions(entry.text, getFeatures()),
          },
        ],
      })
    )
  // The contract's numeric URI scheme is rejected by WHATWG URL. Dispatch
  // these exact identifiers before parsing URLs, preserving legacy resources.
  server.server.setRequestHandler('resources/read', async (request) => {
    const raw = request.params.uri
    if (staticResources[raw])
      return {
        contents: [
          {
            uri: raw,
            mimeType: staticResources[raw]!.mimeType,
            text: filterFeatureInstructions(
              staticResources[raw]!.text,
              getFeatures()
            ),
          },
        ],
      }
    const uri = new URL(raw)
    const match = /^projects-guidance:\/\/system\/([^/]+)\/(\d+)$/.exec(raw)
    if (!match) throw new Error(`Unknown resource: ${raw}`)
    return readGuidance(uri, {
      slug: decodeURIComponent(match[1]!),
      revision: match[2]!,
    })
  })
}
