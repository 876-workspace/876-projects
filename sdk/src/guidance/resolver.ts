import type {
  GuidanceEntry,
  GuidanceResolveInput,
  GuidanceResolveResult,
} from '../types/guidance.js'

export type GuidanceScopes = { organizationId?: string; projectId?: string }

// Preferences are keyed by their first two slug segments
// (preferences/<key>[/<scope-suffix>]), so a scoped artifact overrides the
// default with the same key. Narrower scope wins: project > organization >
// organization default (null scopeId).
const preferenceKey = (slug: string) => slug.split('/').slice(0, 2).join('/')

function scopeRank(
  artifact: GuidanceEntry['artifact'],
  scopes: GuidanceScopes
): number | null {
  if (artifact.scopeType === 'system') return 0
  if (artifact.kind !== 'preference') return null
  if (artifact.scopeType === 'organization') {
    if (artifact.scopeId === null) return 1
    return artifact.scopeId === scopes.organizationId ? 2 : null
  }
  return artifact.scopeId !== null && artifact.scopeId === scopes.projectId
    ? 3
    : null
}

// Execution identity must be resolved by the API before entering this pure function.
export function resolveGuidance(
  entries: GuidanceEntry[],
  input: GuidanceResolveInput,
  scopes: GuidanceScopes = {}
): GuidanceResolveResult {
  const winners = new Map<string, number>()
  for (const { artifact } of entries) {
    const rank = scopeRank(artifact, scopes)
    if (rank === null || artifact.kind !== 'preference') continue
    const key = preferenceKey(artifact.slug)
    winners.set(key, Math.max(winners.get(key) ?? 0, rank))
  }
  const result: GuidanceResolveResult = {
    compliance: { tasks: 'unknown', evidence: 'unknown' },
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
    warnings: [],
  }
  for (const { artifact, revision } of [...entries].sort((a, b) =>
    a.artifact.slug.localeCompare(b.artifact.slug)
  )) {
    if (artifact.status !== 'published') continue
    const selected =
      input.channel === 'canary'
        ? (artifact.canaryRevisionId ?? artifact.stableRevisionId)
        : artifact.stableRevisionId
    if (revision.id !== selected) continue
    const rank = scopeRank(artifact, scopes)
    if (rank === null) continue
    if (
      artifact.kind === 'preference' &&
      winners.get(preferenceKey(artifact.slug)) !== rank
    )
      continue
    if (artifact.slug === 'projects-core')
      result.coreVersion = revision.revision
    const a = revision.applicability
    if (
      input.mode !== 'catalog' &&
      ((a.workIntents.length > 0 &&
        !a.workIntents.includes(input.workIntent)) ||
        (a.roles.length > 0 && !a.roles.includes(input.role)) ||
        (a.executionPatterns.length > 0 &&
          !a.executionPatterns.includes(input.executionPattern)) ||
        (a.harnesses.length > 0 &&
          (!input.harnessKey || !a.harnesses.includes(input.harnessKey))) ||
        (a.recoveryOnly &&
          !input.recovery &&
          input.executionPattern !== 'continued' &&
          input.workIntent !== 'reconciliation'))
    )
      continue
    const item = {
      slug: artifact.slug,
      name: artifact.name,
      description: artifact.description,
      kind: artifact.kind,
      guidanceId: artifact.id,
      revisionId: revision.id,
      revision: revision.revision,
      digest: revision.checksum,
      enforcement: revision.enforcement,
      card: revision.card,
      scopeType: artifact.scopeType,
      scopeId: artifact.scopeId,
      locked: artifact.locked,
      sourceMode: artifact.sourceMode,
      sourcePath: artifact.sourcePath,
      trustTier: artifact.scopeType,
      fetchWith: 'guidance_get' as const,
    }
    const key =
      revision.enforcement === 'mandatory' ? 'required' : revision.enforcement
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
  return result
}
