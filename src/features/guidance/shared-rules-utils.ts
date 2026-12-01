import {
  DEFAULT_RULE_SIZE_WARNING_LINES,
  computeGuidanceStats,
  type GuidanceArtifact,
  type GuidanceRevision,
  type GuidanceStats,
} from '@876/projects/guidance'
import type { GuidanceKind } from './types'

import type { StatusTone } from '@/features/projects/status-tones'

import type {
  ProjectRepositoryTotal,
  ProjectRuleItem,
  ProjectRuleSource,
  RepositoryOption,
  RepositoryRuleStatus,
} from './types'

export const LARGE_RULE_WARNING_COPY = 'Large: agents load this often'
export const KEEP_VERSION_COMMAND = 'eight76 guidance sync'

const KIND_LABELS: Record<GuidanceKind, string> = {
  rule: 'Rule',
  skill: 'Skill',
  guide: 'Guide',
  'harness-guide': 'Harness guide',
  'model-guide': 'Model guide',
  reference: 'Reference',
  template: 'Template',
  preference: 'Preference',
  troubleshooting: 'Troubleshooting',
  core: 'Core',
}

const SOURCE_LABELS: Record<ProjectRuleSource, string> = {
  organization: 'Organization shared',
  team: 'Team',
  project: 'Project',
  mirrored: 'Mirrored archive',
}

export function formatGuidanceKind(kind: GuidanceKind): string {
  return KIND_LABELS[kind] ?? kind
}

export function formatProjectRuleSource(source: ProjectRuleSource): string {
  return SOURCE_LABELS[source]
}

export function formatAppliesTo(
  projectIds: readonly string[],
  repositoryIds: readonly string[]
): string {
  if (projectIds.length === 0 && repositoryIds.length === 0)
    return 'All Projects'

  const parts: string[] = []
  if (projectIds.length > 0) {
    parts.push(
      projectIds.length === 1 ? '1 Project' : `${projectIds.length} Projects`
    )
  }
  if (repositoryIds.length > 0) {
    parts.push(
      repositoryIds.length === 1
        ? '1 repository'
        : `${repositoryIds.length} repositories`
    )
  }
  return parts.join(', ')
}

export function formatTokenEstimate(tokensEstimate: number): string {
  return `~${tokensEstimate} tokens`
}

export type RepositoryStatusSummary = {
  label: string
  tone: StatusTone
  actionable: RepositoryRuleStatus[]
}

export function summarizeRepositoryStatuses(
  statuses: readonly RepositoryRuleStatus[]
): RepositoryStatusSummary {
  if (statuses.length === 0) {
    return {
      label: 'Not checked',
      tone: 'neutral',
      actionable: [],
    }
  }

  const edited = statuses.filter((status) => status.state === 'edited')
  const behind = statuses.filter((status) => status.state === 'behind')
  const actionable = [...edited, ...behind]

  if (edited.length > 0 && behind.length > 0) {
    return {
      label: `${edited.length} edited, ${behind.length} behind`,
      tone: 'warning',
      actionable,
    }
  }
  if (edited.length > 0) {
    return {
      label: `${edited.length} edited`,
      tone: 'warning',
      actionable,
    }
  }
  if (behind.length > 0) {
    return {
      label: `${behind.length} behind`,
      tone: 'info',
      actionable,
    }
  }

  return {
    label: 'In sync',
    tone: 'positive',
    actionable: [],
  }
}

export function pickDisplayRevision(
  artifact: Pick<GuidanceArtifact, 'stableRevisionId' | 'canaryRevisionId'>,
  revisions: readonly GuidanceRevision[]
): GuidanceRevision | null {
  if (revisions.length === 0) return null
  if (artifact.stableRevisionId) {
    const stable = revisions.find((rev) => rev.id === artifact.stableRevisionId)
    if (stable) return stable
  }
  return revisions.reduce((latest, current) =>
    current.revision > latest.revision ? current : latest
  )
}

export function resolveRevisionStats(
  revision: GuidanceRevision | null,
  warningLines = DEFAULT_RULE_SIZE_WARNING_LINES
): { stats: GuidanceStats; large: boolean } {
  if (!revision) {
    return {
      stats: { lines: 0, bytes: 0, tokensEstimate: 0 },
      large: false,
    }
  }
  const stats = revision.stats ?? computeGuidanceStats(revision.bodyMarkdown)
  return {
    stats,
    large: stats.lines > warningLines,
  }
}

export function computeRepositoryTotals(
  rules: readonly ProjectRuleItem[],
  repositories: readonly RepositoryOption[],
  warningLines = DEFAULT_RULE_SIZE_WARNING_LINES
): ProjectRepositoryTotal[] {
  return repositories.map((repo) => {
    const matching = rules.filter(
      (rule) =>
        rule.repositoryIds.length === 0 || rule.repositoryIds.includes(repo.id)
    )
    let tokensEstimate = 0
    let lines = 0
    for (const rule of matching) {
      tokensEstimate += rule.stats.tokensEstimate
      lines += rule.stats.lines
    }
    return {
      repositoryId: repo.id,
      repositoryName: repo.name,
      ruleCount: matching.length,
      tokensEstimate,
      lines,
      large: lines > warningLines,
    }
  })
}
