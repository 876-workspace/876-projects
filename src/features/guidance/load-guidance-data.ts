import 'server-only'

import {
  DEFAULT_RULE_SIZE_WARNING_LINES,
  type GuidanceArtifact,
  type GuidanceRevision,
} from '@876/projects/guidance'

import { projects } from '@/lib/clients/projects'

import {
  computeRepositoryTotals,
  pickDisplayRevision,
  resolveRevisionStats,
} from './shared-rules-utils'
import type {
  OrganizationSharedRulesData,
  ProjectOption,
  ProjectRuleItem,
  ProjectRuleSource,
  ProjectRulesData,
  RepositoryOption,
  SharedRuleItem,
} from './types'

const RETRIEVE_BATCH_SIZE = 8

async function resolveRuleSizeWarningLines(
  orgId: string,
  projectId?: string
): Promise<number> {
  const result = await projects.preferences.list(orgId, {
    ...(projectId ? { projectId } : {}),
    keys: ['guidance.ruleSizeWarning'],
  })
  if (result.error || !result.data) return DEFAULT_RULE_SIZE_WARNING_LINES

  const match = result.data.preferences.find(
    (pref) => pref.key === 'guidance.ruleSizeWarning'
  )
  return typeof match?.value === 'number' && Number.isFinite(match.value)
    ? match.value
    : DEFAULT_RULE_SIZE_WARNING_LINES
}

async function mapBatched<T, U>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T) => Promise<U>
): Promise<U[]> {
  const results: U[] = []
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize)
    const settled = await Promise.all(chunk.map(worker))
    results.push(...settled)
  }
  return results
}

async function retrieveRevisionForArtifact(
  orgId: string,
  artifact: GuidanceArtifact
): Promise<GuidanceRevision | null> {
  const detail = await projects.guidanceAdmin.retrieve(orgId, artifact.slug, {
    scopeType: artifact.scopeType,
    ...(artifact.scopeId ? { scopeId: artifact.scopeId } : {}),
  })
  if (detail.error || !detail.data) return null
  return pickDisplayRevision(detail.data.artifact, detail.data.revisions)
}

function buildSharedRuleItem(
  artifact: GuidanceArtifact,
  revision: GuidanceRevision | null,
  warningLines: number
): SharedRuleItem {
  const { stats, large } = resolveRevisionStats(revision, warningLines)
  return {
    id: artifact.id,
    slug: artifact.slug,
    title: artifact.name,
    kind: artifact.kind,
    scopeType: artifact.scopeType,
    scopeId: artifact.scopeId ?? null,
    sourceMode: artifact.sourceMode ?? null,
    status: artifact.status,
    revisionNumber: revision?.revision ?? null,
    projectIds: revision?.applicability.projects ?? [],
    repositoryIds: revision?.applicability.repositories ?? [],
    stats,
    large,
    // Phase 15 standards-check verification populates repository sync drift.
    repositoryStatuses: [],
  }
}

/**
 * Loads organization-level shared rules, promotable mirrored archives, and the
 * Project / repository pickers for `/settings/shared-rules`.
 */
export async function loadOrganizationSharedRules(
  orgId: string
): Promise<OrganizationSharedRulesData> {
  const [artifactsResult, projectsResult, reposResult, warningLines] =
    await Promise.all([
      projects.guidanceAdmin.list(orgId),
      projects.projects.list(orgId, { limit: 100 }),
      projects.delivery.repositories.list(orgId),
      resolveRuleSizeWarningLines(orgId),
    ])

  const projectOptions: ProjectOption[] =
    projectsResult.data?.data.map((project) => ({
      id: project.id,
      name: project.name,
      key: project.key,
    })) ?? []

  const repositoryOptions: RepositoryOption[] =
    reposResult.data?.data.map((repo) => ({
      id: repo.id,
      name: repo.name,
    })) ?? []

  if (artifactsResult.error || !artifactsResult.data) {
    return {
      sharedRules: [],
      mirroredRules: [],
      projects: projectOptions,
      repositories: repositoryOptions,
      warningLines,
      error:
        artifactsResult.error?.message ?? 'Shared rules could not be loaded.',
    }
  }

  const relevant = artifactsResult.data.filter(
    (artifact) =>
      artifact.scopeType === 'organization' ||
      artifact.sourceMode === 'mirrored'
  )

  const items = await mapBatched(
    relevant,
    RETRIEVE_BATCH_SIZE,
    async (artifact) => {
      const revision = await retrieveRevisionForArtifact(orgId, artifact)
      return buildSharedRuleItem(artifact, revision, warningLines)
    }
  )

  return {
    sharedRules: items.filter(
      (item) =>
        item.scopeType === 'organization' && item.sourceMode !== 'mirrored'
    ),
    mirroredRules: items.filter((item) => item.sourceMode === 'mirrored'),
    projects: projectOptions,
    repositories: repositoryOptions,
    warningLines,
    error: null,
  }
}

function classifyProjectArtifactSource(
  artifact: GuidanceArtifact,
  projectId: string,
  teamIds: ReadonlyMap<string, string>
): ProjectRuleSource | null {
  if (artifact.scopeType === 'project' && artifact.scopeId === projectId) {
    return artifact.sourceMode === 'mirrored' ? 'mirrored' : 'project'
  }
  if (
    artifact.scopeType === 'team' &&
    artifact.scopeId &&
    teamIds.has(artifact.scopeId)
  ) {
    return 'team'
  }
  if (artifact.scopeType === 'organization') {
    return 'organization'
  }
  return null
}

/**
 * Loads rules and skills that apply to a single Project along with per-repository
 * token totals for `/projects/[projectId]/settings`.
 */
export async function loadProjectRules(
  orgId: string,
  projectId: string
): Promise<ProjectRulesData> {
  const [
    artifactsResult,
    projectReposResult,
    orgReposResult,
    teamsResult,
    warningLines,
  ] = await Promise.all([
    projects.guidanceAdmin.list(orgId),
    projects.delivery.repositories.listByProject(orgId, projectId),
    projects.delivery.repositories.list(orgId),
    projects.projectTeams.list(orgId, projectId),
    resolveRuleSizeWarningLines(orgId, projectId),
  ])

  const teamById = new Map<string, string>()
  for (const row of teamsResult.data?.data ?? []) {
    teamById.set(row.teamId, row.team.name)
  }

  const repoNameById = new Map<string, string>()
  for (const repo of orgReposResult.data?.data ?? []) {
    repoNameById.set(repo.id, repo.name)
  }

  const projectRepositories: RepositoryOption[] = (
    projectReposResult.data?.data ?? []
  ).map((binding) => ({
    id: binding.repositoryId,
    name: repoNameById.get(binding.repositoryId) ?? binding.repositoryId,
  }))

  if (artifactsResult.error || !artifactsResult.data) {
    return {
      rules: [],
      repositoryTotals: computeRepositoryTotals(
        [],
        projectRepositories,
        warningLines
      ),
      warningLines,
      error:
        artifactsResult.error?.message ??
        'Rules and skills could not be loaded.',
    }
  }

  const candidates = artifactsResult.data
    .map((artifact) => ({
      artifact,
      source: classifyProjectArtifactSource(artifact, projectId, teamById),
    }))
    .filter(
      (
        entry
      ): entry is { artifact: GuidanceArtifact; source: ProjectRuleSource } =>
        entry.source !== null
    )

  const resolved = await mapBatched(
    candidates,
    RETRIEVE_BATCH_SIZE,
    async ({ artifact, source }) => {
      const revision = await retrieveRevisionForArtifact(orgId, artifact)
      const applicableProjectIds = revision?.applicability.projects ?? []
      if (
        source === 'organization' &&
        applicableProjectIds.length > 0 &&
        !applicableProjectIds.includes(projectId)
      ) {
        return null
      }

      const { stats, large } = resolveRevisionStats(revision, warningLines)
      const item: ProjectRuleItem = {
        id: artifact.id,
        slug: artifact.slug,
        title: artifact.name,
        kind: artifact.kind,
        source,
        sourceDetail:
          source === 'team' && artifact.scopeId
            ? (teamById.get(artifact.scopeId) ?? null)
            : null,
        revisionNumber: revision?.revision ?? null,
        stats,
        large,
        canPromote: source === 'mirrored',
        repositoryIds: revision?.applicability.repositories ?? [],
      }
      return item
    }
  )

  const rules = resolved.filter(
    (item): item is ProjectRuleItem => item !== null
  )
  return {
    rules,
    repositoryTotals: computeRepositoryTotals(
      rules,
      projectRepositories,
      warningLines
    ),
    warningLines,
    error: null,
  }
}
