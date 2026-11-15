import { matchesGuidancePath } from './paths.js'
import {
  computeGuidanceStats,
  type GuidanceArtifact,
  type GuidanceEntry,
  type GuidanceResolvedSource,
  type GuidanceResolveInput,
  type GuidanceResolveResult,
  type ModelMatch,
} from '../types/guidance.js'

export type GuidanceScopes = {
  organizationId?: string
  // Ordered: the first team is the project's lead team.
  teamIds?: string[]
  projectId?: string
  repositoryId?: string
}

export type ResolveGuidanceOptions = {
  ruleSizeWarningLines?: number
}

export const DEFAULT_RULE_SIZE_WARNING_LINES = 400

type ScopedArtifact = Pick<
  GuidanceArtifact,
  'scopeType' | 'scopeId' | 'organizationId'
>

// Narrower scope ranks higher: system < organization default < organization <
// team < project. Null means the artifact does not apply to these scopes.
export function guidanceScopeRank(
  artifact: ScopedArtifact,
  scopes: GuidanceScopes
): number | null {
  if (
    artifact.organizationId !== null &&
    artifact.organizationId !== scopes.organizationId
  )
    return null
  if (artifact.scopeType === 'system') return 0
  if (artifact.scopeType === 'organization') {
    if (artifact.scopeId === null) return 1
    return artifact.scopeId === scopes.organizationId ? 2 : null
  }
  if (artifact.scopeId === null) return null
  if (artifact.scopeType === 'team')
    return scopes.teamIds?.includes(artifact.scopeId) ? 3 : null
  return artifact.scopeId === scopes.projectId ? 4 : null
}

// Candidates share one slug. A locked artifact beats anything narrower, so the
// broadest lock wins; otherwise the narrowest scope wins. Between teams, the
// earlier team in scopes.teamIds wins.
export function selectGuidanceWinner<
  T extends ScopedArtifact & Pick<GuidanceArtifact, 'id' | 'slug' | 'locked'>,
>(candidates: readonly T[], scopes: GuidanceScopes): T | null {
  const ranked = candidates.flatMap((artifact) => {
    const rank = guidanceScopeRank(artifact, scopes)
    return rank === null ? [] : [{ artifact, rank }]
  })
  const locked = ranked.filter(({ artifact }) => artifact.locked)
  const pool = locked.length > 0 ? locked : ranked
  if (pool.length === 0) return null
  const ranks = pool.map(({ rank }) => rank)
  const best = locked.length > 0 ? Math.min(...ranks) : Math.max(...ranks)
  const tied = pool.filter(({ rank }) => rank === best)
  const teamOrder = ({ artifact }: (typeof tied)[number]) =>
    scopes.teamIds?.indexOf(artifact.scopeId ?? '') ?? -1
  return [...tied].sort((a, b) => teamOrder(a) - teamOrder(b))[0]!.artifact
}

const matchesTargetScopes = (
  scopeType: GuidanceArtifact['scopeType'],
  a: Pick<GuidanceEntry['revision']['applicability'], 'projects' | 'repositories'>,
  scopes: GuidanceScopes
): boolean => {
  if (scopeType === 'system') return true
  if (
    (a.projects?.length ?? 0) > 0 &&
    (!scopes.projectId || !a.projects.includes(scopes.projectId))
  )
    return false
  if (
    (a.repositories?.length ?? 0) > 0 &&
    (!scopes.repositoryId || !a.repositories.includes(scopes.repositoryId))
  )
    return false
  return true
}

const selectedRevisionId = (
  artifact: GuidanceEntry['artifact'],
  channel: GuidanceResolveInput['channel']
) =>
  channel === 'canary'
    ? (artifact.canaryRevisionId ?? artifact.stableRevisionId)
    : artifact.stableRevisionId

export type GuidanceModelIdentity = {
  modelKey: string | null
  modelFamily: string | null
  modelDeveloper: string | null
  /** Runtime capability; false drops every model guide. */
  modelGuidance: boolean
}

export type { ModelMatch }

/**
 * All selector levels at which a model guide matches (broad to specific: developer, family, model).
 *
 * Developer keys in `modelDevelopers` are lower-case catalog developer ids
 * (e.g. 'google', 'anthropic', 'openai'). Developer matching is exact string equality (D5).
 */
export function modelGuideMatches(
  a: {
    models: readonly string[]
    modelFamilies: readonly string[]
    modelDevelopers: readonly string[]
  },
  identity: GuidanceModelIdentity
): ModelMatch[] {
  const matches: ModelMatch[] = []
  if (
    identity.modelDeveloper !== null &&
    a.modelDevelopers.includes(identity.modelDeveloper)
  )
    matches.push('developer')
  const family = identity.modelFamily
  if (
    family !== null &&
    a.modelFamilies.some((f) =>
      f.endsWith('*') ? family.startsWith(f.slice(0, -1)) : f === family
    )
  )
    matches.push('family')
  if (identity.modelKey !== null && a.models.includes(identity.modelKey))
    matches.push('model')
  return matches
}

/** The most specific level at which a model guide matches, or null. */
export function modelGuideMatch(
  a: {
    models: readonly string[]
    modelFamilies: readonly string[]
    modelDevelopers: readonly string[]
  },
  identity: GuidanceModelIdentity
): ModelMatch | null {
  if (identity.modelKey !== null && a.models.includes(identity.modelKey))
    return 'model'
  const family = identity.modelFamily
  if (
    family !== null &&
    a.modelFamilies.some((f) =>
      f.endsWith('*') ? family.startsWith(f.slice(0, -1)) : f === family
    )
  )
    return 'family'
  if (
    identity.modelDeveloper !== null &&
    a.modelDevelopers.includes(identity.modelDeveloper)
  )
    return 'developer'
  return null
}

// Execution identity must be resolved by the API before entering this pure function.
export function resolveGuidance(
  entries: GuidanceEntry[],
  input: GuidanceResolveInput,
  scopes: GuidanceScopes = {},
  identity?: GuidanceModelIdentity,
  options: ResolveGuidanceOptions = {}
): GuidanceResolveResult {
  const ruleSizeWarningLines =
    options.ruleSizeWarningLines ?? DEFAULT_RULE_SIZE_WARNING_LINES
  const candidates = new Map<string, GuidanceEntry['artifact'][]>()
  for (const { artifact, revision } of entries) {
    if (artifact.status !== 'published') continue
    if (revision.id !== selectedRevisionId(artifact, input.channel)) continue
    candidates.set(artifact.slug, [
      ...(candidates.get(artifact.slug) ?? []),
      artifact,
    ])
  }
  const winners = new Set(
    [...candidates.values()].map(
      (artifacts) => selectGuidanceWinner(artifacts, scopes)?.id
    )
  )
  const result: GuidanceResolveResult = {
    compliance: { tasks: 'unknown', evidence: 'unknown', docs: 'not-required' },
    required: [],
    recommended: [],
    optional: [],
    coreVersion: 0,
    repoContract: input.repoContract,
    harnessUnknown:
      !input.harnessKey ||
      !entries.some((e) =>
        e.revision.applicability.harnesses.includes(input.harnessKey!)
      ),
    stale: false,
    guidanceDegraded: false,
    resolutionVersion: '1',
    version: 0,
    warnings: [],
    preferences: [],
    targets: [],
  }
  for (const { artifact, revision, source } of [...entries].sort((a, b) =>
    a.artifact.slug.localeCompare(b.artifact.slug)
  )) {
    if (artifact.status !== 'published') continue
    if (revision.id !== selectedRevisionId(artifact, input.channel)) continue
    if (!winners.has(artifact.id)) continue
    if (artifact.slug === 'projects-core')
      result.coreVersion = revision.revision
    const a = revision.applicability
    let modelMatch: ModelMatch | null = null
    let matchedBy: ModelMatch[] | undefined = undefined
    if (artifact.kind === 'model-guide') {
      if (!identity?.modelGuidance) continue
      const matches = modelGuideMatches(a, identity)
      if (input.mode !== 'catalog' && matches.length === 0) continue
      if (matches.length > 0) {
        matchedBy = matches
        modelMatch = modelGuideMatch(a, identity)
      }
    }
    if (
      input.mode !== 'catalog' &&
      ((artifact.kind === 'troubleshooting' &&
        !input.toolName &&
        !input.errorCode) ||
        (a.workIntents.length > 0 &&
          !a.workIntents.includes(input.workIntent)) ||
        (a.roles.length > 0 && !a.roles.includes(input.role)) ||
        (a.executionPatterns.length > 0 &&
          !a.executionPatterns.includes(input.executionPattern)) ||
        (a.harnesses.length > 0 &&
          (!input.harnessKey || !a.harnesses.includes(input.harnessKey))) ||
        (a.recoveryOnly &&
          !input.recovery &&
          input.executionPattern !== 'continued' &&
          input.workIntent !== 'reconciliation') ||
        (a.paths.length > 0 &&
          input.paths !== undefined &&
          input.paths.length > 0 &&
          !matchesGuidancePath(a.paths, input.paths)) ||
        (a.tools.length > 0 &&
          (!input.toolName || !a.tools.includes(input.toolName))) ||
        (a.errorCodes.length > 0 &&
          (!input.errorCode || !a.errorCodes.includes(input.errorCode))) ||
        !matchesTargetScopes(artifact.scopeType, a, scopes))
    )
      continue
    const enforcement =
      source && revision.enforcement === 'mandatory'
        ? ('recommended' as const)
        : revision.enforcement
    const stats = revision.stats ?? computeGuidanceStats(revision.bodyMarkdown)
    const large = stats.lines > ruleSizeWarningLines
    const resolvedSource: string | GuidanceResolvedSource = source ?? {
      scope: artifact.scopeType,
      shared:
        artifact.sourceMode === 'projects' &&
        (artifact.scopeType === 'organization' ||
          artifact.scopeType === 'team') &&
        artifact.scopeId !== null,
      revision: revision.revision,
    }
    const item = {
      slug: artifact.slug,
      name: artifact.name,
      description: artifact.description,
      kind: artifact.kind,
      ...(modelMatch ? { modelMatch } : {}),
      ...(matchedBy && matchedBy.length > 0 ? { matchedBy } : {}),
      guidanceId: artifact.id,
      revisionId: revision.id,
      revision: revision.revision,
      digest: revision.checksum,
      enforcement,
      card: revision.card,
      scopeType: artifact.scopeType,
      scopeId: artifact.scopeId,
      locked: artifact.locked,
      sourceMode: artifact.sourceMode,
      sourcePath: artifact.sourcePath,
      source: resolvedSource,
      stats,
      large,
      trustTier: artifact.scopeType,
      fetchWith: 'guidance_get' as const,
    }
    const key = enforcement === 'mandatory' ? 'required' : enforcement
    result[key].push(item)
  }
  if (result.coreVersion === 0) {
    result.guidanceDegraded = true
    result.warnings.push({
      code: 'GUIDANCE_NOT_RESOLVED',
      message:
        'Published Core is unavailable; retain the bundled mandatory contract.',
    })
  }
  if (
    input.bundledCoreVersion !== undefined &&
    input.bundledCoreVersion < result.coreVersion
  )
    result.warnings.push({
      code: 'MCP_INSTRUCTIONS_STALE',
      message: 'Update the Projects MCP runtime.',
    })
  if (input.repoContract !== 'current')
    result.warnings.push({
      code: 'REPO_CONTRACT_STALE',
      message: `Repository contract is ${input.repoContract}; run 876 projects doctor.`,
    })
  if (identity || input.model) {
    const requested = input.model ?? identity?.modelKey ?? null
    const resolved = Boolean(
      identity &&
      (identity.modelKey !== null ||
        identity.modelFamily !== null ||
        identity.modelDeveloper !== null)
    )
    result.model = {
      requested,
      modelKey: identity?.modelKey ?? null,
      modelFamily: identity?.modelFamily ?? null,
      modelDeveloper: identity?.modelDeveloper ?? null,
      resolved,
    }
  }
  const returned = [...result.required, ...result.recommended, ...result.optional]
  const totalLines = returned.reduce(
    (sum, item) => sum + (item.stats?.lines ?? 0),
    0
  )
  const totalBytes = returned.reduce(
    (sum, item) => sum + (item.stats?.bytes ?? 0),
    0
  )
  result.stats = {
    lines: totalLines,
    bytes: totalBytes,
    tokensEstimate: Math.ceil(totalBytes / 4),
  }
  return result
}

const MATCH_ORDER: Record<ModelMatch, number> = {
  developer: 0,
  family: 1,
  model: 2,
}

/** Model guides broad to specific (developer, family, model), then by slug. */
export function sortModelGuides<
  T extends { slug: string; modelMatch?: ModelMatch },
>(items: readonly T[]): T[] {
  return [...items].sort(
    (x, y) =>
      MATCH_ORDER[x.modelMatch ?? 'developer'] -
        MATCH_ORDER[y.modelMatch ?? 'developer'] || x.slug.localeCompare(y.slug)
  )
}

/** Guidance for a delegation target: harness guides, then model guides broad to specific. */
export function targetGuidance(result: GuidanceResolveResult) {
  const all = [...result.required, ...result.recommended, ...result.optional]
  return [
    ...all.filter((item) => item.kind === 'harness-guide'),
    ...sortModelGuides(all.filter((item) => item.kind === 'model-guide')),
  ]
}
